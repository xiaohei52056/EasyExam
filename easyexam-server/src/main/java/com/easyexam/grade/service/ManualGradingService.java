package com.easyexam.grade.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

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
import com.easyexam.grade.dto.BatchReleaseResult;
import com.easyexam.grade.dto.ExamRecordDetail;
import com.easyexam.grade.dto.GradingExamSummary;
import com.easyexam.grade.dto.ManualGradeRequest;
import com.easyexam.grade.entity.GradingAudit;
import com.easyexam.grade.mapper.GradingAuditMapper;
import com.easyexam.security.LoginUser;
import com.easyexam.security.SecurityUtils;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;

/**
 * 教师人工阅卷与成绩发布核心服务。
 *
 * <p>所有入口基于 JWT 当前登录教师，并要求考试 publisher_id 与当前教师一致；
 * 不存在、非本人统一返回 404。评分与发布在事务内对 exam_record 行 SELECT ... FOR UPDATE 串行化，
 * 锁内重新读取答案并全量重算，防止并发覆盖和增量误差。</p>
 */
@Service
public class ManualGradingService {

    private static final Logger log = LoggerFactory.getLogger(ManualGradingService.class);

    private static final String TEACHER = "TEACHER";
    private static final String IN_PROGRESS = "IN_PROGRESS";
    private static final String SUBMITTED = "SUBMITTED";
    private static final String TIMEOUT_SUBMITTED = "TIMEOUT_SUBMITTED";

    private static final String GRADING_AUTO_COMPLETED = "AUTO_COMPLETED";
    private static final String GRADING_PENDING_MANUAL = "PENDING_MANUAL";
    private static final String GRADING_IN_PROGRESS = "GRADING";
    private static final String GRADING_COMPLETED = "COMPLETED";

    private static final String RELEASE_NOT_READY = "NOT_READY";
    private static final String RELEASE_READY = "READY";
    private static final String RELEASE_PUBLISHED = "PUBLISHED";

    private static final String ANSWER_PENDING_MANUAL = "PENDING_MANUAL";
    private static final String ANSWER_GRADED_MANUAL = "GRADED_MANUAL";

    private static final int COMMENT_MAX_LENGTH = 1000;
    private static final int COMMENT_SUMMARY_MAX_LENGTH = 200;
    private static final Pattern HTML_TAG_PATTERN = Pattern.compile("(?is)<\\s*/?\\s*[a-zA-Z!][^>]*>");

    private final ExamMapper examMapper;
    private final ExamRecordMapper examRecordMapper;
    private final AnswerRecordMapper answerRecordMapper;
    private final SubjectMapper subjectMapper;
    private final GradingAuditMapper gradingAuditMapper;
    private final GradingScoreCalculator scoreCalculator;
    private final GradeService gradeService;
    private final ObjectMapperHolder objectMapperHolder;
    private final Clock clock;

    public ManualGradingService(ExamMapper examMapper, ExamRecordMapper examRecordMapper,
            AnswerRecordMapper answerRecordMapper, SubjectMapper subjectMapper,
            GradingAuditMapper gradingAuditMapper, GradingScoreCalculator scoreCalculator,
            GradeService gradeService, com.fasterxml.jackson.databind.ObjectMapper objectMapper, Clock clock) {
        this.examMapper = examMapper;
        this.examRecordMapper = examRecordMapper;
        this.answerRecordMapper = answerRecordMapper;
        this.subjectMapper = subjectMapper;
        this.gradingAuditMapper = gradingAuditMapper;
        this.scoreCalculator = scoreCalculator;
        this.gradeService = gradeService;
        this.objectMapperHolder = new ObjectMapperHolder(objectMapper);
        this.clock = clock;
    }

    // ---------------------------------------------------------------------
    // 阅卷中心列表
    // ---------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<GradingExamSummary> listGradingExams() {
        LoginUser teacher = requireTeacher();
        List<Exam> exams = examMapper.selectList(Wrappers.<Exam>lambdaQuery()
                .eq(Exam::getPublisherId, teacher.id())
                .orderByDesc(Exam::getId));
        List<GradingExamSummary> result = new ArrayList<>();
        for (Exam exam : exams) {
            List<PaperSnapshotItem> snapshot = safeSnapshot(exam.getPaperSnapshot());
            boolean snapshotManual = snapshot.stream().anyMatch(scoreCalculator::isManualItem);
            int manualCount = snapshot.isEmpty()
                    ? (exam.getManualQuestionCount() == null ? 0 : exam.getManualQuestionCount())
                    : (int) snapshot.stream().filter(scoreCalculator::isManualItem).count();
            BigDecimal manualTotal = snapshot.isEmpty()
                    ? (exam.getManualTotalScore() == null ? BigDecimal.ZERO : exam.getManualTotalScore())
                    : snapshot.stream().filter(scoreCalculator::isManualItem)
                            .map(item -> item.score() == null ? BigDecimal.ZERO : item.score())
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
            manualTotal = scoreCalculator.scale(manualTotal);
            boolean hasManual = snapshotManual || manualCount > 0;

            List<ExamRecord> records = examRecordMapper.selectList(Wrappers.<ExamRecord>lambdaQuery()
                    .eq(ExamRecord::getExamId, exam.getId()));
            int submitted = 0;
            int pendingManual = 0;
            int grading = 0;
            int completed = 0;
            int ready = 0;
            int published = 0;
            int unreleased = 0;
            for (ExamRecord record : records) {
                if (!isSubmitted(record)) {
                    continue;
                }
                submitted++;
                String gradingStatus = normalizedGradingStatus(exam, record, hasManual);
                String releaseStatus = normalizedReleaseStatus(exam, record, hasManual);
                switch (gradingStatus) {
                    case GRADING_PENDING_MANUAL -> pendingManual++;
                    case GRADING_IN_PROGRESS -> grading++;
                    case GRADING_COMPLETED -> completed++;
                    default -> {
                    }
                }
                if (RELEASE_PUBLISHED.equals(releaseStatus)) {
                    published++;
                } else {
                    unreleased++;
                    if (RELEASE_READY.equals(releaseStatus)) {
                        ready++;
                    }
                }
            }
            if (!hasManual && pendingManual == 0 && grading == 0 && completed == 0) {
                continue;
            }
            Subject subject = exam.getSubjectId() == null ? null : subjectMapper.selectById(exam.getSubjectId());
            result.add(new GradingExamSummary(
                    exam.getId(),
                    exam.getTitle(),
                    subject == null ? null : subject.getName(),
                    exam.getStatus(),
                    exam.getEndTime(),
                    manualCount,
                    manualTotal,
                    records.size(),
                    submitted,
                    pendingManual,
                    grading,
                    completed,
                    ready,
                    published,
                    unreleased));
        }
        return result;
    }

    // ---------------------------------------------------------------------
    // 人工评分 / 修改评分
    // ---------------------------------------------------------------------

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ExamRecordDetail grade(Long examId, Long recordId, Long questionId, ManualGradeRequest request) {
        LoginUser teacher = requireTeacher();
        requireOwnedExam(teacher.id(), examId);
        ExamRecord record = lockRecord(examId, recordId);
        if (!isSubmitted(record)) {
            throw new BusinessException(409, "考试尚未交卷，不能阅卷");
        }
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        boolean hasManual = snapshot.stream().anyMatch(scoreCalculator::isManualItem);
        if (RELEASE_PUBLISHED.equals(normalizedReleaseStatus(null, record, hasManual))) {
            throw new BusinessException(409, "成绩已发布，不能修改");
        }
        if (questionId == null) {
            throw new BusinessException(404, "题目不存在或不属于当前考试");
        }
        PaperSnapshotItem item = findSnapshotItem(snapshot, questionId);
        if (item == null) {
            throw new BusinessException(404, "题目不存在或不属于当前考试");
        }
        if (!scoreCalculator.isManualAnswerType(item)) {
            throw new BusinessException(400, "该题不支持人工阅卷");
        }
        if (request == null) {
            throw new BusinessException(400, "评分请求不能为空");
        }
        BigDecimal score = validateScore(request.score(), item.score());
        String comment = normalizeComment(request.comment());

        AnswerRecord answer = answerRecordMapper.selectOne(Wrappers.<AnswerRecord>lambdaQuery()
                .eq(AnswerRecord::getExamRecordId, record.getId())
                .eq(AnswerRecord::getQuestionId, questionId)
                .last("FOR UPDATE"));
        if (answer == null) {
            throw new BusinessException(404, "答题记录不存在");
        }
        String oldStatus = normalizedAnswerStatus(answer);
        if (!ANSWER_PENDING_MANUAL.equals(oldStatus) && !ANSWER_GRADED_MANUAL.equals(oldStatus)) {
            throw new BusinessException(409, "答题记录状态异常，不能人工评分");
        }
        BigDecimal oldScore = ANSWER_GRADED_MANUAL.equals(oldStatus) && answer.getScore() != null
                ? scoreCalculator.scale(answer.getScore()) : null;
        String oldComment = normalizeExistingComment(answer.getGraderComment());

        if (ANSWER_GRADED_MANUAL.equals(oldStatus) && oldScore != null
                && oldScore.compareTo(score) == 0 && Objects.equals(oldComment, comment)) {
            return gradeService.detail(examId, recordId);
        }

        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        BigDecimal questionScore = scoreCalculator.scale(item.score());
        answer.setScore(score);
        answer.setIsCorrect(score.compareTo(questionScore) == 0 ? 1 : 0);
        answer.setGradingStatus(ANSWER_GRADED_MANUAL);
        answer.setGradedBy(teacher.id());
        answer.setGradedAt(now);
        answer.setGraderComment(comment);
        if (answerRecordMapper.updateById(answer) != 1) {
            throw new IllegalStateException("人工评分写入失败");
        }

        GradingAudit audit = new GradingAudit();
        audit.setExamRecordId(record.getId());
        audit.setQuestionId(questionId);
        audit.setOperatorId(teacher.id());
        audit.setOldScore(oldScore);
        audit.setNewScore(score);
        audit.setCommentChanged(Objects.equals(oldComment, comment) ? 0 : 1);
        audit.setCommentSummary(summarizeComment(comment));
        audit.setCreatedAt(now);
        if (gradingAuditMapper.insert(audit) != 1) {
            throw new IllegalStateException("评分审计写入失败");
        }

        List<AnswerRecord> answers = 	answerRecordMapper.selectList(Wrappers.<AnswerRecord>lambdaQuery()
                .eq(AnswerRecord::getExamRecordId, record.getId()));
        GradingScoreCalculator.ScoreSummary summary = scoreCalculator.calculate(snapshot, answers);
        State state = deriveState(summary);
        applySummary(record, summary, state);
        if (examRecordMapper.updateById(record) != 1) {
            throw new IllegalStateException("考试记录状态更新失败");
        }
        log.info("manual grade saved examId={} recordId={} questionId={} operatorId={} oldScore={} newScore={}",
                examId, recordId, questionId, teacher.id(), oldScore, score);
        return gradeService.detail(examId, recordId);
    }

    // ---------------------------------------------------------------------
    // 单份发布 / 批量发布
    // ---------------------------------------------------------------------

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ExamRecordDetail release(Long examId, Long recordId) {
        LoginUser teacher = requireTeacher();
        requireOwnedExam(teacher.id(), examId);
        ExamRecord record = lockRecord(examId, recordId);
        if (!isSubmitted(record)) {
            throw new BusinessException(409, "考试尚未交卷，不能发布成绩");
        }
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        boolean hasManual = snapshot.stream().anyMatch(scoreCalculator::isManualItem);
        String storedRelease = normalizedReleaseStatus(null, record, hasManual);
        if (RELEASE_PUBLISHED.equals(storedRelease)) {
            return gradeService.detail(examId, recordId);
        }

        List<AnswerRecord> answers = answerRecordMapper.selectList(Wrappers.<AnswerRecord>lambdaQuery()
                .eq(AnswerRecord::getExamRecordId, record.getId()));
        GradingScoreCalculator.ScoreSummary summary = scoreCalculator.calculate(snapshot, answers);
        if (summary.manualQuestionCount() == 0) {
            throw new BusinessException(409, "该考试无需人工阅卷，成绩已自动发布");
        }
        if (summary.pendingManualCount() > 0
                || summary.gradedManualCount() < summary.manualQuestionCount()) {
            throw new BusinessException(409, "仍有主观题未完成阅卷，不能发布");
        }
        String gradingStatus = normalizedGradingStatus(null, record, true);
        if (!GRADING_COMPLETED.equals(gradingStatus)) {
            throw new BusinessException(409, "阅卷状态未完成，不能发布");
        }
        if (!RELEASE_READY.equals(storedRelease)) {
            throw new BusinessException(409, "成绩尚未就绪，不能发布");
        }

        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        applySummary(record, summary, new State(GRADING_COMPLETED, RELEASE_PUBLISHED));
        record.setReleasedAt(now);
        record.setReleasedBy(teacher.id());
        if (examRecordMapper.updateById(record) != 1) {
            throw new IllegalStateException("成绩发布状态更新失败");
        }
        log.info("exam record result released examId={} recordId={} operatorId={}",
                examId, recordId, teacher.id());
        return gradeService.detail(examId, recordId);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public BatchReleaseResult releaseAll(Long examId) {
        LoginUser teacher = requireTeacher();
        requireOwnedExam(teacher.id(), examId);
        List<ExamRecord> records = examRecordMapper.selectList(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getExamId, examId)
                .in(ExamRecord::getStatus, SUBMITTED, TIMEOUT_SUBMITTED)
                .orderByAsc(ExamRecord::getId)
                .last("FOR UPDATE"));
        List<Long> released = new ArrayList<>();
        List<Long> already = new ArrayList<>();
        List<Long> skipped = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        for (ExamRecord record : records) {
            List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
            boolean hasManual = snapshot.stream().anyMatch(scoreCalculator::isManualItem);
            String storedRelease = normalizedReleaseStatus(null, record, hasManual);
            if (RELEASE_PUBLISHED.equals(storedRelease)) {
                already.add(record.getId());
                continue;
            }
            List<AnswerRecord> answers = answerRecordMapper.selectList(Wrappers.<AnswerRecord>lambdaQuery()
                    .eq(AnswerRecord::getExamRecordId, record.getId()));
            GradingScoreCalculator.ScoreSummary summary = scoreCalculator.calculate(snapshot, answers);
            String gradingStatus = normalizedGradingStatus(null, record, true);
            boolean ready = summary.manualQuestionCount() > 0
                    && summary.pendingManualCount() == 0
                    && summary.gradedManualCount() == summary.manualQuestionCount()
                    && GRADING_COMPLETED.equals(gradingStatus)
                    && RELEASE_READY.equals(storedRelease);
            if (!ready) {
                skipped.add(record.getId());
                continue;
            }
            applySummary(record, summary, new State(GRADING_COMPLETED, RELEASE_PUBLISHED));
            record.setReleasedAt(now);
            record.setReleasedBy(teacher.id());
            if (examRecordMapper.updateById(record) != 1) {
                throw new IllegalStateException("批量发布状态更新失败");
            }
            released.add(record.getId());
        }
        log.info("exam results batch released examId={} operatorId={} submitted={} released={} already={} skipped={}",
                examId, teacher.id(), records.size(), released.size(), already.size(), skipped.size());
        return new BatchReleaseResult(examId, records.size(), released.size(), already.size(), skipped.size(),
                released, already, skipped);
    }

    // ---------------------------------------------------------------------
    // 权限、校验与写库辅助
    // ---------------------------------------------------------------------

    private LoginUser requireTeacher() {
        LoginUser user = SecurityUtils.currentUser();
        if (user == null || user.id() == null || !TEACHER.equalsIgnoreCase(user.role())) {
            throw new BusinessException(403, "仅教师可访问阅卷接口");
        }
        return user;
    }

    private Exam requireOwnedExam(Long teacherId, Long examId) {
        Exam exam = examId == null ? null : examMapper.selectById(examId);
        if (exam == null || !Objects.equals(teacherId, exam.getPublisherId())) {
            throw new BusinessException(404, "考试不存在");
        }
        return exam;
    }

    private ExamRecord lockRecord(Long examId, Long recordId) {
        ExamRecord record = recordId == null ? null : examRecordMapper.selectOne(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getId, recordId)
                .eq(ExamRecord::getExamId, examId)
                .last("FOR UPDATE"));
        if (record == null) {
            throw new BusinessException(404, "考试记录不存在");
        }
        return record;
    }

    private boolean isSubmitted(ExamRecord record) {
        return record != null
                && (SUBMITTED.equals(record.getStatus()) || TIMEOUT_SUBMITTED.equals(record.getStatus()));
    }

    private PaperSnapshotItem findSnapshotItem(List<PaperSnapshotItem> snapshot, Long questionId) {
        for (PaperSnapshotItem item : snapshot) {
            if (item != null && Objects.equals(item.questionId(), questionId)) {
                return item;
            }
        }
        return null;
    }

    private BigDecimal validateScore(BigDecimal rawScore, BigDecimal questionScore) {
        if (rawScore == null) {
            throw new BusinessException(400, "评分不能为空");
        }
        if (rawScore.stripTrailingZeros().scale() > GradingScoreCalculator.SCORE_SCALE) {
            throw new BusinessException(400, "评分最多保留两位小数");
        }
        BigDecimal maxScore = scoreCalculator.scale(questionScore);
        if (rawScore.signum() < 0) {
            throw new BusinessException(400, "得分不能小于 0");
        }
        if (rawScore.compareTo(maxScore) > 0) {
            throw new BusinessException(400, "得分不能超过该题满分");
        }
        return rawScore.setScale(GradingScoreCalculator.SCORE_SCALE, RoundingMode.HALF_UP);
    }

    private String normalizeComment(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.strip();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > COMMENT_MAX_LENGTH) {
            throw new BusinessException(400, "评语不能超过 1000 个字符");
        }
        for (int index = 0; index < trimmed.length(); index++) {
            char ch = trimmed.charAt(index);
            if (ch == '\n' || ch == '\r' || ch == '\t') {
                continue;
            }
            if (Character.isISOControl(ch)) {
                throw new BusinessException(400, "评语包含非法控制字符");
            }
        }
        if (trimmed.contains("<!--") || HTML_TAG_PATTERN.matcher(trimmed).find()) {
            throw new BusinessException(400, "评语不能包含 HTML 或脚本内容");
        }
        return trimmed;
    }

    private String normalizeExistingComment(String existing) {
        if (existing == null) {
            return null;
        }
        String stripped = existing.strip();
        return stripped.isEmpty() ? null : stripped;
    }

    private String summarizeComment(String comment) {
        if (comment == null) {
            return null;
        }
        String singleLine = comment.replaceAll("[\\r\\n\\t]+", " ").strip();
        return singleLine.length() <= COMMENT_SUMMARY_MAX_LENGTH
                ? singleLine : singleLine.substring(0, COMMENT_SUMMARY_MAX_LENGTH);
    }

    private String normalizedAnswerStatus(AnswerRecord answer) {
        if (answer == null || !StringUtils.hasText(answer.getGradingStatus())) {
            return ANSWER_PENDING_MANUAL;
        }
        return answer.getGradingStatus().trim().toUpperCase(Locale.ROOT);
    }

    private String normalizedGradingStatus(Exam exam, ExamRecord record, boolean hasManual) {
        if (StringUtils.hasText(record.getGradingStatus())) {
            return record.getGradingStatus().trim().toUpperCase(Locale.ROOT);
        }
        if (IN_PROGRESS.equals(record.getStatus())) {
            return hasManual ? GRADING_PENDING_MANUAL : GRADING_AUTO_COMPLETED;
        }
        return hasManual ? GRADING_PENDING_MANUAL : GRADING_AUTO_COMPLETED;
    }

    private String normalizedReleaseStatus(Exam exam, ExamRecord record, boolean hasManual) {
        if (StringUtils.hasText(record.getReleaseStatus())) {
            return record.getReleaseStatus().trim().toUpperCase(Locale.ROOT);
        }
        if (IN_PROGRESS.equals(record.getStatus())) {
            return RELEASE_NOT_READY;
        }
        return hasManual ? RELEASE_NOT_READY : RELEASE_PUBLISHED;
    }

    private State deriveState(GradingScoreCalculator.ScoreSummary summary) {
        if (summary.pendingManualCount() > 0) {
            if (summary.gradedManualCount() == 0) {
                return new State(GRADING_PENDING_MANUAL, RELEASE_NOT_READY);
            }
            return new State(GRADING_IN_PROGRESS, RELEASE_NOT_READY);
        }
        return new State(GRADING_COMPLETED, RELEASE_READY);
    }

    private void applySummary(ExamRecord record, GradingScoreCalculator.ScoreSummary summary, State state) {
        record.setObjectiveScore(summary.objectiveScore());
        record.setSubjectiveScore(summary.subjectiveScore());
        record.setTotalScore(summary.totalScore());
        record.setCorrectCount(summary.correctCount());
        record.setWrongCount(summary.wrongCount());
        record.setUnansweredCount(summary.unansweredCount());
        record.setQuestionCount(summary.questionCount());
        record.setGradingStatus(state.gradingStatus());
        record.setReleaseStatus(state.releaseStatus());
    }

    private List<PaperSnapshotItem> parseSnapshot(String json) {
        try {
            return objectMapperHolder.readSnapshot(json);
        } catch (RuntimeException exception) {
            throw new BusinessException(500, "试卷快照解析失败");
        }
    }

    private List<PaperSnapshotItem> safeSnapshot(String json) {
        try {
            return objectMapperHolder.readSnapshot(json);
        } catch (RuntimeException exception) {
            return List.of();
        }
    }

    /**
     * 仅用于让构造器注入的 ObjectMapper 读写快照，不改变 GradeService 的快照解析口径。
     */
    private static final class ObjectMapperHolder {
        private static final com.fasterxml.jackson.core.type.TypeReference<List<PaperSnapshotItem>> TYPE =
                new com.fasterxml.jackson.core.type.TypeReference<>() {
                };
        private final com.fasterxml.jackson.databind.ObjectMapper objectMapper;

        private ObjectMapperHolder(com.fasterxml.jackson.databind.ObjectMapper objectMapper) {
            this.objectMapper = objectMapper;
        }

        private List<PaperSnapshotItem> readSnapshot(String json) {
            if (!StringUtils.hasText(json)) {
                return List.of();
            }
            try {
                return objectMapper.readValue(json, TYPE);
            } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
                throw new IllegalStateException("snapshot parse failed", exception);
            }
        }
    }

    private record State(String gradingStatus, String releaseStatus) {
    }
}