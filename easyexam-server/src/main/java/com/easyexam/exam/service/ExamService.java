package com.easyexam.exam.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.common.BusinessException;
import com.easyexam.common.PageResult;
import com.easyexam.exam.dto.ExamRequest;
import com.easyexam.exam.dto.ExamView;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.paper.entity.Paper;
import com.easyexam.paper.entity.PaperQuestion;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.paper.mapper.PaperQuestionMapper;
import com.easyexam.question.domain.AnswerConfigValidator;
import com.easyexam.question.domain.GradingMode;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.question.domain.ValidatedAnswerConfig;
import com.easyexam.question.dto.QuestionOption;
import com.easyexam.question.entity.Question;
import com.easyexam.question.mapper.QuestionMapper;
import com.easyexam.security.SecurityUtils;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class ExamService {

    private static final Set<String> STATUSES = Set.of("DRAFT", "PUBLISHED", "CLOSED");

    private final ExamMapper examMapper;
    private final PaperMapper paperMapper;
    private final PaperQuestionMapper paperQuestionMapper;
    private final QuestionMapper questionMapper;
    private final SubjectMapper subjectMapper;
    private final ObjectMapper objectMapper;
    private final AnswerConfigValidator answerConfigValidator;
    private final ExamRecordMapper examRecordMapper;
    private final Clock clock;

    public ExamService(ExamMapper examMapper, PaperMapper paperMapper, PaperQuestionMapper paperQuestionMapper,
            QuestionMapper questionMapper, SubjectMapper subjectMapper, ObjectMapper objectMapper,
            AnswerConfigValidator answerConfigValidator, ExamRecordMapper examRecordMapper, Clock clock) {
        this.examMapper = examMapper;
        this.paperMapper = paperMapper;
        this.paperQuestionMapper = paperQuestionMapper;
        this.questionMapper = questionMapper;
        this.subjectMapper = subjectMapper;
        this.objectMapper = objectMapper;
        this.answerConfigValidator = answerConfigValidator;
        this.examRecordMapper = examRecordMapper;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResult<ExamView> list(int page, int size, Long subjectId, String keyword, String status) {
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 100);
        String normalizedStatus = null;
        if (StringUtils.hasText(status)) {
            normalizedStatus = status.trim().toUpperCase(Locale.ROOT);
            if (!STATUSES.contains(normalizedStatus)) {
                throw new BusinessException(400, "考试状态只能是 DRAFT、PUBLISHED 或 CLOSED");
            }
        }
        if (subjectId != null) {
            getOwnedSubject(subjectId);
        }

        var query = Wrappers.<Exam>lambdaQuery()
                .eq(Exam::getPublisherId, SecurityUtils.currentUserId());
        if (subjectId != null) {
            query.eq(Exam::getSubjectId, subjectId);
        }
        if (normalizedStatus != null) {
            query.eq(Exam::getStatus, normalizedStatus);
        }
        if (StringUtils.hasText(keyword)) {
            query.like(Exam::getTitle, keyword.trim());
        }
        query.orderByDesc(Exam::getCreatedAt).orderByDesc(Exam::getId);

        Page<Exam> result = examMapper.selectPage(new Page<>(safePage, safeSize), query);
        Map<Long, Paper> papers = loadPapers(result.getRecords());
        Map<Long, Subject> subjects = loadSubjects(result.getRecords());
        List<ExamView> records = result.getRecords().stream()
                .map(exam -> toView(exam, papers.get(exam.getPaperId()), subjects.get(exam.getSubjectId())))
                .toList();
        return new PageResult<>(result.getCurrent(), result.getSize(), result.getTotal(), records);
    }

    @Transactional(readOnly = true)
    public ExamView detail(Long id) {
        Exam exam = getOwned(id);
        return toView(exam, paperMapper.selectById(exam.getPaperId()), subjectMapper.selectById(exam.getSubjectId()));
    }

    @Transactional
    public ExamView create(ExamRequest request) {
        Paper paper = getOwnedPaper(request.paperId());
        ensureSubjectActiveForEdit(getOwnedSubject(paper.getSubjectId()));
        ensurePaperUsable(paper);
        validateTimes(request.startTime(), request.endTime(), request.durationMinutes(), false);
        Exam exam = new Exam();
        apply(exam, request, paper);
        exam.setManualQuestionCount(0);
        exam.setManualTotalScore(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
        exam.setStatus("DRAFT");
        exam.setPublisherId(SecurityUtils.currentUserId());
        examMapper.insert(exam);
        return detail(exam.getId());
    }

    @Transactional
    public ExamView update(Long id, ExamRequest request) {
        Exam exam = getOwned(id);
        ensureDraft(exam);
        ensureSubjectActiveForEdit(getOwnedSubject(exam.getSubjectId()));
        Paper paper = getOwnedPaper(request.paperId());
        ensureSubjectActiveForEdit(getOwnedSubject(paper.getSubjectId()));
        ensurePaperUsable(paper);
        validateTimes(request.startTime(), request.endTime(), request.durationMinutes(), false);
        apply(exam, request, paper);
        examMapper.updateById(exam);
        return detail(id);
    }

    @Transactional
    public ExamView publish(Long id) {
        Exam exam = getOwned(id);
        if ("PUBLISHED".equals(exam.getStatus())) {
            return detail(id);
        }
        if ("CLOSED".equals(exam.getStatus())) {
            if (!exam.getEndTime().isAfter(LocalDateTime.now(clock))) {
                throw new BusinessException(400, "考试结束时间已过，不能重新开放，请新建考试");
            }
            // 重新开放已关闭考试：保留原试卷快照、发布时间、答卷与成绩，仅恢复考试状态
            exam.setStatus("PUBLISHED");
            examMapper.updateById(exam);
            return detail(id);
        }
        if (!"DRAFT".equals(exam.getStatus())) {
            throw new BusinessException(409, "当前考试状态不允许发布");
        }
        ensureSubjectActiveForPublish(getOwnedSubject(exam.getSubjectId()));
        Paper paper = getOwnedPaper(exam.getPaperId());
        ensurePaperUsable(paper);
        validateTimes(exam.getStartTime(), exam.getEndTime(), exam.getDurationMinutes(), true);

        List<PaperSnapshotItem> snapshot = buildSnapshot(paper.getId());
        if (snapshot.isEmpty()) {
            throw new BusinessException(400, "试卷没有题目，不能发布考试");
        }
        try {
            exam.setPaperSnapshot(objectMapper.writeValueAsString(snapshot));
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "试卷快照生成失败");
        }
        int manualQuestionCount = (int) snapshot.stream()
                .filter(PaperSnapshotItem::isManualGrading)
                .count();
        BigDecimal manualTotalScore = snapshot.stream()
                .filter(PaperSnapshotItem::isManualGrading)
                .map(item -> item.score() == null ? BigDecimal.ZERO : item.score())
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        exam.setManualQuestionCount(manualQuestionCount);
        exam.setManualTotalScore(manualTotalScore);
        exam.setStatus("PUBLISHED");
        exam.setPublishedAt(LocalDateTime.now(clock));
        examMapper.updateById(exam);

        if (!"PUBLISHED".equals(paper.getStatus())) {
            paper.setStatus("PUBLISHED");
            paperMapper.updateById(paper);
        }
        return detail(id);
    }

    @Transactional
    public ExamView close(Long id) {
        Exam exam = getOwned(id);
        if ("CLOSED".equals(exam.getStatus())) {
            return detail(id);
        }
        if (!"PUBLISHED".equals(exam.getStatus())) {
            throw new BusinessException(409, "草稿考试不能关闭，请先发布");
        }
        exam.setStatus("CLOSED");
        examMapper.updateById(exam);
        return detail(id);
    }

    /**
     * 复制任意本人考试为新的草稿考试：不复制试卷快照、答卷、成绩与发布时间，后续可修改并重新发布。
     */
    @Transactional
    public ExamView copy(Long id) {
        Exam source = getOwned(id);
        Subject subject = getOwnedSubject(source.getSubjectId());
        ensureSubjectActiveForEdit(subject);
        Paper paper = getOwnedPaper(source.getPaperId());
        ensurePaperUsable(paper);

        Exam copy = new Exam();
        copy.setPaperId(source.getPaperId());
        copy.setSubjectId(source.getSubjectId());
        copy.setTitle(copyTitle(source.getTitle()));
        copy.setDescription(source.getDescription());
        copy.setStartTime(source.getStartTime());
        copy.setEndTime(source.getEndTime());
        copy.setDurationMinutes(source.getDurationMinutes());
        copy.setPaperSnapshot(null);
        copy.setManualQuestionCount(0);
        copy.setManualTotalScore(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
        copy.setStatus("DRAFT");
        copy.setPublisherId(SecurityUtils.currentUserId());
        copy.setPublishedAt(null);
        examMapper.insert(copy);
        return toView(copy, paper, subject);
    }

    /**
     * 仅允许删除没有任何考试记录的草稿或已关闭考试；已发布考试须先关闭，物理/逻辑删除由 MyBatis-Plus 逻辑删除接管。
     */
    @Transactional
    public void delete(Long id) {
        Exam exam = getOwned(id);
        if ("PUBLISHED".equals(exam.getStatus())) {
            throw new BusinessException(409, "已发布考试不能删除，请先关闭考试");
        }
        if (!"DRAFT".equals(exam.getStatus()) && !"CLOSED".equals(exam.getStatus())) {
            throw new BusinessException(409, "当前考试状态不允许删除");
        }
        Long recordCount = examRecordMapper.selectCount(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getExamId, id));
        if (recordCount != null && recordCount > 0) {
            throw new BusinessException(409, "该考试已有学生答卷或考试记录，不能删除");
        }
        examMapper.deleteById(id);
    }

    private String copyTitle(String sourceTitle) {
        String base = StringUtils.hasText(sourceTitle) ? sourceTitle.trim() : "考试";
        String suffix = "（副本）";
        int maxBaseLength = 200 - suffix.length();
        if (base.length() > maxBaseLength) {
            base = base.substring(0, maxBaseLength);
        }
        return base + suffix;
    }

    private void ensureDraft(Exam exam) {
        if (!"DRAFT".equals(exam.getStatus())) {
            throw new BusinessException(409, "已发布或已关闭的考试不能修改");
        }
    }

    private void ensurePaperUsable(Paper paper) {
        if ("CLOSED".equals(paper.getStatus())) {
            throw new BusinessException(400, "已关闭的试卷不能用于考试");
        }
    }

    private void validateTimes(LocalDateTime start, LocalDateTime end, Integer durationMinutes, boolean publishing) {
        if (start == null || end == null) {
            throw new BusinessException(400, "考试开始时间和结束时间不能为空");
        }
        if (!start.isBefore(end)) {
            throw new BusinessException(400, "考试开始时间必须早于结束时间");
        }
        if (durationMinutes == null || durationMinutes < 1 || durationMinutes > 600) {
            throw new BusinessException(400, "考试时长应为 1-600 分钟");
        }
        long windowMinutes = Duration.between(start, end).toMinutes();
        if (windowMinutes < durationMinutes) {
            throw new BusinessException(400, "考试时长不能超过考试时间窗口");
        }
        if (publishing && !end.isAfter(LocalDateTime.now(clock))) {
            throw new BusinessException(400, "考试结束时间必须晚于当前服务端时间");
        }
    }

    private void apply(Exam exam, ExamRequest request, Paper paper) {
        exam.setPaperId(paper.getId());
        exam.setSubjectId(paper.getSubjectId());
        exam.setTitle(request.title().trim());
        exam.setDescription(request.description() == null ? "" : request.description().trim());
        exam.setStartTime(request.startTime());
        exam.setEndTime(request.endTime());
        exam.setDurationMinutes(request.durationMinutes());
    }

    private List<PaperSnapshotItem> buildSnapshot(Long paperId) {
        List<PaperQuestion> relations = paperQuestionMapper.selectList(
                Wrappers.<PaperQuestion>lambdaQuery()
                        .eq(PaperQuestion::getPaperId, paperId)
                        .orderByAsc(PaperQuestion::getSortOrder));
        if (relations.isEmpty()) {
            return List.of();
        }
        Set<Long> questionIds = relations.stream().map(PaperQuestion::getQuestionId)
                .collect(java.util.stream.Collectors.toSet());
        Map<Long, Question> questions = questionMapper.selectByIds(questionIds).stream()
                .collect(java.util.stream.Collectors.toMap(Question::getId, question -> question));
        return relations.stream().map(relation -> {
            Question question = questions.get(relation.getQuestionId());
            if (question == null) {
                throw new BusinessException(409, "试卷包含已删除题目，不能发布考试");
            }
            return buildSnapshotItem(question, relation);
        }).toList();
    }

    private PaperSnapshotItem buildSnapshotItem(Question question, PaperQuestion relation) {
        QuestionType questionType = QuestionType.fromCodeOrNull(question.getType());
        if (questionType == null) {
            throw new BusinessException(409, "试卷包含不支持的题型，不能发布考试");
        }
        GradingMode gradingMode;
        try {
            gradingMode = questionType.resolveGradingMode(question.getGradingMode());
        } catch (BusinessException exception) {
            throw new BusinessException(409, "题目阅卷模式与题型不匹配，不能发布考试");
        }
        ValidatedAnswerConfig validated;
        try {
            validated = answerConfigValidator.validate(questionType, parseAnswerConfig(question.getAnswerConfig()));
        } catch (BusinessException exception) {
            throw new BusinessException(409, "题目题型配置无效，不能发布考试：" + exception.getMessage());
        }
        JsonNode snapshotConfig = validated == null ? null : validated.config();
        return new PaperSnapshotItem(
                question.getId(),
                questionType.name(),
                question.getContent(),
                parseOptions(question.getOptions()),
                question.getAnswer(),
                question.getAnalysis(),
                question.getDifficulty(),
                relation.getScore(),
                relation.getSortOrder(),
                gradingMode.name(),
                snapshotConfig
        );
    }

    private Exam getOwned(Long id) {
        Exam exam = examMapper.selectById(id);
        if (exam == null || !SecurityUtils.currentUserId().equals(exam.getPublisherId())) {
            throw new BusinessException(404, "考试不存在");
        }
        getOwnedPaper(exam.getPaperId());
        return exam;
    }

    private Paper getOwnedPaper(Long paperId) {
        Paper paper = paperMapper.selectById(paperId);
        if (paper == null || !SecurityUtils.currentUserId().equals(paper.getCreatorId())) {
            throw new BusinessException(404, "试卷不存在");
        }
        getOwnedSubject(paper.getSubjectId());
        return paper;
    }

    private Subject getOwnedSubject(Long subjectId) {
        Subject subject = subjectMapper.selectById(subjectId);
        if (subject == null || !SecurityUtils.currentUserId().equals(subject.getTeacherId())) {
            throw new BusinessException(404, "课程不存在");
        }
        return subject;
    }

    private void ensureSubjectActiveForEdit(Subject subject) {
        if (subject.getStatus() == null || subject.getStatus() != 1) {
            throw new BusinessException(409, "课程已停用，不能在该课程下新建或修改考试");
        }
    }

    private void ensureSubjectActiveForPublish(Subject subject) {
        if (subject.getStatus() == null || subject.getStatus() != 1) {
            throw new BusinessException(409, "课程已停用，不能发布该课程下的考试，请先启用课程");
        }
    }

    private Map<Long, Paper> loadPapers(List<Exam> exams) {
        Set<Long> ids = exams.stream().map(Exam::getPaperId).collect(java.util.stream.Collectors.toSet());
        Map<Long, Paper> papers = new LinkedHashMap<>();
        if (ids.isEmpty()) {
            return papers;
        }
        paperMapper.selectByIds(ids).forEach(paper -> papers.put(paper.getId(), paper));
        return papers;
    }

    private Map<Long, Subject> loadSubjects(List<Exam> exams) {
        Set<Long> ids = exams.stream().map(Exam::getSubjectId).collect(java.util.stream.Collectors.toSet());
        Map<Long, Subject> subjects = new LinkedHashMap<>();
        if (ids.isEmpty()) {
            return subjects;
        }
        subjectMapper.selectByIds(ids).forEach(subject -> subjects.put(subject.getId(), subject));
        return subjects;
    }

    private ExamView toView(Exam exam, Paper paper, Subject subject) {
        return new ExamView(
                exam.getId(),
                exam.getPaperId(),
                paper == null ? null : paper.getTitle(),
                exam.getSubjectId(),
                subject == null ? null : subject.getName(),
                exam.getTitle(),
                exam.getDescription(),
                exam.getStartTime(),
                exam.getEndTime(),
                exam.getDurationMinutes(),
                exam.getStatus(),
                exam.getPublisherId(),
                exam.getPublishedAt(),
                paper == null ? BigDecimal.ZERO : paper.getTotalScore(),
                paper == null ? 0 : paper.getQuestionCount(),
                StringUtils.hasText(exam.getPaperSnapshot()),
                exam.getManualQuestionCount() == null ? 0 : exam.getManualQuestionCount(),
                exam.getManualTotalScore() == null ? BigDecimal.ZERO : exam.getManualTotalScore(),
                exam.getCreatedAt(),
                exam.getUpdatedAt()
        );
    }

    private JsonNode parseAnswerConfig(String answerConfig) {
        if (!StringUtils.hasText(answerConfig)) {
            return null;
        }
        try {
            return objectMapper.readTree(answerConfig);
        } catch (JsonProcessingException exception) {
            throw new BusinessException(409, "题目题型配置数据异常，不能发布考试");
        }
    }

    private List<QuestionOption> parseOptions(String options) {
        if (!StringUtils.hasText(options)) {
            return List.of();
        }
        try {
            return objectMapper.readValue(options, new TypeReference<List<QuestionOption>>() {
            });
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "题目选项数据异常");
        }
    }
}
