package com.easyexam.question.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.grade.service.GradingScoreCalculator;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.question.dto.QuestionAnswerCorrectionRequest;
import com.easyexam.question.dto.QuestionAnswerCorrectionResult;
import com.easyexam.question.dto.QuestionOption;
import com.easyexam.question.entity.Question;
import com.easyexam.question.mapper.QuestionMapper;
import com.easyexam.security.SecurityUtils;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.student.service.StudentAnswerGrader;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * 标准答案更正：只更新客观题答案，并同步已发布/已关闭考试与所有考试记录中的快照答案，
 * 对已交卷记录重新自动评分并全量重算成绩。人工题评分与发布状态保持不变。
 */
@Service
public class QuestionAnswerCorrectionService {

    private static final Logger log = LoggerFactory.getLogger(QuestionAnswerCorrectionService.class);

    private static final String IN_PROGRESS = "IN_PROGRESS";
    private static final String SUBMITTED = "SUBMITTED";
    private static final String TIMEOUT_SUBMITTED = "TIMEOUT_SUBMITTED";
    private static final String ANSWER_AUTO_GRADED = "AUTO_GRADED";

    private static final TypeReference<List<PaperSnapshotItem>> SNAPSHOT_TYPE =
            new TypeReference<>() {
            };
    private static final TypeReference<List<QuestionOption>> OPTIONS_TYPE =
            new TypeReference<>() {
            };

    private final QuestionMapper questionMapper;
    private final SubjectMapper subjectMapper;
    private final ExamMapper examMapper;
    private final ExamRecordMapper examRecordMapper;
    private final AnswerRecordMapper answerRecordMapper;
    private final GradingScoreCalculator scoreCalculator;
    private final ObjectMapper objectMapper;

    public QuestionAnswerCorrectionService(QuestionMapper questionMapper, SubjectMapper subjectMapper,
            ExamMapper examMapper, ExamRecordMapper examRecordMapper, AnswerRecordMapper answerRecordMapper,
            GradingScoreCalculator scoreCalculator, ObjectMapper objectMapper) {
        this.questionMapper = questionMapper;
        this.subjectMapper = subjectMapper;
        this.examMapper = examMapper;
        this.examRecordMapper = examRecordMapper;
        this.answerRecordMapper = answerRecordMapper;
        this.scoreCalculator = scoreCalculator;
        this.objectMapper = objectMapper;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public QuestionAnswerCorrectionResult correctAnswer(Long questionId, QuestionAnswerCorrectionRequest request) {
        Long teacherId = SecurityUtils.currentUserId();
        Question question = questionId == null ? null : questionMapper.selectById(questionId);
        if (question == null || !Objects.equals(teacherId, question.getCreatorId())) {
            throw new BusinessException(404, "题目不存在");
        }
        Subject subject = subjectMapper.selectById(question.getSubjectId());
        if (subject == null || !Objects.equals(teacherId, subject.getTeacherId())) {
            throw new BusinessException(404, "课程不存在");
        }
        if (subject.getStatus() == null || subject.getStatus() != 1) {
            throw new BusinessException(409, "课程已停用，不能在该课程下新建或修改题目");
        }
        if (request == null || !StringUtils.hasText(request.answer())) {
            throw new BusinessException(400, "标准答案不能为空");
        }

        QuestionType type = QuestionType.fromCodeOrNull(question.getType());
        if (type == null || !type.isLegacyObjective()) {
            throw new BusinessException(400, "仅支持更正单选题、多选题、判断题的标准答案");
        }
        String newAnswer = normalizeAnswer(type, request.answer(), parseOptions(question.getOptions()));
        String oldAnswer = question.getAnswer() == null ? "" : question.getAnswer();
        if (!newAnswer.equals(oldAnswer)) {
            question.setAnswer(newAnswer);
            if (questionMapper.updateById(question) != 1) {
                throw new IllegalStateException("题目标准答案更新失败");
            }
        }

        int affectedExamCount = 0;
        int affectedRecordCount = 0;
        int regradedRecordCount = 0;
        int changedRecordCount = 0;

        List<Exam> exams = examMapper.selectList(Wrappers.<Exam>lambdaQuery()
                .eq(Exam::getPublisherId, teacherId)
                .last("FOR UPDATE"));
        for (Exam exam : exams) {
            List<PaperSnapshotItem> examSnapshot = parseSnapshot(exam.getPaperSnapshot());
            if (examSnapshot.isEmpty() || findItem(examSnapshot, questionId) == null) {
                continue;
            }
            List<PaperSnapshotItem> updatedExamSnapshot = replaceAnswer(examSnapshot, questionId, newAnswer);
            exam.setPaperSnapshot(serializeSnapshot(updatedExamSnapshot));
            if (examMapper.updateById(exam) != 1) {
                throw new IllegalStateException("考试快照标准答案更新失败");
            }
            affectedExamCount++;

            List<ExamRecord> records = examRecordMapper.selectList(Wrappers.<ExamRecord>lambdaQuery()
                    .eq(ExamRecord::getExamId, exam.getId())
                    .orderByAsc(ExamRecord::getId)
                    .last("FOR UPDATE"));
            for (ExamRecord record : records) {
                List<PaperSnapshotItem> recordSnapshot = parseSnapshot(record.getPaperSnapshot());
                PaperSnapshotItem target = findItem(recordSnapshot, questionId);
                if (target == null) {
                    continue;
                }
                List<PaperSnapshotItem> updatedRecordSnapshot = replaceAnswer(recordSnapshot, questionId, newAnswer);
                record.setPaperSnapshot(serializeSnapshot(updatedRecordSnapshot));
                affectedRecordCount++;

                if (!isSubmitted(record)) {
                    if (examRecordMapper.updateById(record) != 1) {
                        throw new IllegalStateException("考试记录快照标准答案更新失败");
                    }
                    continue;
                }

                List<AnswerRecord> answers = new ArrayList<>(answerRecordMapper.selectList(
                        Wrappers.<AnswerRecord>lambdaQuery()
                                .eq(AnswerRecord::getExamRecordId, record.getId())));
                AnswerRecord targetAnswer = answers.stream()
                        .filter(answer -> answer != null && Objects.equals(answer.getQuestionId(), questionId))
                        .findFirst()
                        .orElse(null);
                if (targetAnswer == null || QuestionType.fromCodeOrNull(target.type()) == null
                        || !QuestionType.fromCode(target.type()).isLegacyObjective()) {
                    if (examRecordMapper.updateById(record) != 1) {
                        throw new IllegalStateException("考试记录快照标准答案更新失败");
                    }
                    continue;
                }

                boolean oldCorrect = Integer.valueOf(1).equals(targetAnswer.getIsCorrect());
                BigDecimal oldScore = targetAnswer.getScore() == null
                        ? BigDecimal.ZERO : scoreCalculator.scale(targetAnswer.getScore());
                boolean answered = StringUtils.hasText(targetAnswer.getAnswer());
                boolean newCorrect = answered
                        && StudentAnswerGrader.isCorrect(target.type(), targetAnswer.getAnswer(), newAnswer);
                BigDecimal questionScore = scoreCalculator.scale(target.score());
                BigDecimal newScore = newCorrect ? questionScore
                        : BigDecimal.ZERO.setScale(GradingScoreCalculator.SCORE_SCALE, RoundingMode.HALF_UP);

                targetAnswer.setQuestionScore(questionScore);
                targetAnswer.setIsCorrect(newCorrect ? 1 : 0);
                targetAnswer.setScore(newScore);
                targetAnswer.setGradingStatus(ANSWER_AUTO_GRADED);
                if (answerRecordMapper.updateById(targetAnswer) != 1) {
                    throw new IllegalStateException("答题记录自动评分更新失败");
                }

                GradingScoreCalculator.ScoreSummary summary =
                        scoreCalculator.calculate(updatedRecordSnapshot, answers);
                record.setObjectiveScore(summary.objectiveScore());
                record.setSubjectiveScore(summary.subjectiveScore());
                record.setTotalScore(summary.totalScore());
                record.setCorrectCount(summary.correctCount());
                record.setWrongCount(summary.wrongCount());
                record.setUnansweredCount(summary.unansweredCount());
                record.setQuestionCount(summary.questionCount());
                record.setGradingStatus(resolveGradingStatus(summary));
                if (examRecordMapper.updateById(record) != 1) {
                    throw new IllegalStateException("考试记录成绩重算更新失败");
                }
                regradedRecordCount++;
                if (oldCorrect != newCorrect || oldScore.compareTo(newScore) != 0) {
                    changedRecordCount++;
                }
            }
        }

        log.info("question standard answer corrected questionId={} teacherId={} oldAnswer={} newAnswer={} "
                        + "affectedExams={} affectedRecords={} regradedRecords={} changedRecords={}",
                questionId, teacherId, oldAnswer, newAnswer, affectedExamCount,
                affectedRecordCount, regradedRecordCount, changedRecordCount);
        return new QuestionAnswerCorrectionResult(questionId, oldAnswer, newAnswer,
                affectedExamCount, affectedRecordCount, regradedRecordCount, changedRecordCount);
    }

    private String normalizeAnswer(QuestionType type, String rawAnswer, List<QuestionOption> options) {
        String answer = rawAnswer == null ? "" : rawAnswer.trim();
        return switch (type) {
            case SINGLE -> {
                Set<String> keys = optionKeys(options);
                yield QuestionAnswerNormalizer.normalizeSingle(answer, keys);
            }
            case MULTIPLE -> {
                Set<String> keys = optionKeys(options);
                yield QuestionAnswerNormalizer.normalizeMultiple(answer, keys);
            }
            case JUDGE -> QuestionAnswerNormalizer.normalizeJudge(answer);
            default -> throw new BusinessException(400, "仅支持更正单选题、多选题、判断题的标准答案");
        };
    }

    private Set<String> optionKeys(List<QuestionOption> options) {
        return options.stream()
                .filter(Objects::nonNull)
                .map(QuestionOption::key)
                .filter(StringUtils::hasText)
                .map(key -> key.trim().toUpperCase(Locale.ROOT))
                .collect(Collectors.toSet());
    }

    private List<QuestionOption> parseOptions(String optionsJson) {
        if (!StringUtils.hasText(optionsJson)) {
            return List.of();
        }
        try {
            List<QuestionOption> options = objectMapper.readValue(optionsJson, OPTIONS_TYPE);
            return options == null ? List.of() : options;
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "题目选项数据异常");
        }
    }

    private List<PaperSnapshotItem> replaceAnswer(List<PaperSnapshotItem> snapshot, Long questionId, String newAnswer) {
        List<PaperSnapshotItem> updated = new ArrayList<>(snapshot.size());
        for (PaperSnapshotItem item : snapshot) {
            if (item != null && Objects.equals(item.questionId(), questionId)) {
                updated.add(new PaperSnapshotItem(
                        item.questionId(),
                        item.type(),
                        item.content(),
                        item.options(),
                        newAnswer,
                        item.analysis(),
                        item.difficulty(),
                        item.score(),
                        item.sortOrder(),
                        item.gradingMode(),
                        item.answerConfig()));
            } else {
                updated.add(item);
            }
        }
        return updated;
    }

    private PaperSnapshotItem findItem(List<PaperSnapshotItem> snapshot, Long questionId) {
        for (PaperSnapshotItem item : snapshot) {
            if (item != null && Objects.equals(item.questionId(), questionId)) {
                return item;
            }
        }
        return null;
    }

    private boolean isSubmitted(ExamRecord record) {
        return record != null
                && (SUBMITTED.equals(record.getStatus()) || TIMEOUT_SUBMITTED.equals(record.getStatus()));
    }

    private String resolveGradingStatus(GradingScoreCalculator.ScoreSummary summary) {
        if (summary.manualQuestionCount() == 0) {
            return "AUTO_COMPLETED";
        }
        if (summary.pendingManualCount() > 0) {
            return summary.gradedManualCount() == 0 ? "PENDING_MANUAL" : "GRADING";
        }
        return "COMPLETED";
    }

    private List<PaperSnapshotItem> parseSnapshot(String json) {
        if (!StringUtils.hasText(json)) {
            return List.of();
        }
        try {
            List<PaperSnapshotItem> items = objectMapper.readValue(json, SNAPSHOT_TYPE);
            return items == null ? List.of() : items;
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "试卷快照解析失败");
        }
    }

    private String serializeSnapshot(List<PaperSnapshotItem> snapshot) {
        try {
            return objectMapper.writeValueAsString(snapshot);
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "试卷快照序列化失败");
        }
    }
}