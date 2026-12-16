package com.easyexam.grade.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.common.BusinessException;
import com.easyexam.common.PageResult;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.service.FileStorageService;
import com.easyexam.grade.dto.ExamRecordDetail;
import com.easyexam.grade.dto.ExamRecordQuestion;
import com.easyexam.grade.dto.ExamRecordView;
import com.easyexam.grade.dto.ExamStatistics;
import com.easyexam.question.domain.FillAnswerConfig;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.security.SecurityUtils;
import com.easyexam.student.dto.StudentAttachmentView;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.student.service.StudentQuestionConfigService;
import com.easyexam.user.entity.SysUser;
import com.easyexam.user.mapper.SysUserMapper;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * 教师端成绩查询。只读 exam_record / answer_record，不重新阅卷。
 *
 * <p>所有入口先校验考试归属于当前登录教师，禁止按前端传入的 publisherId 做权限判断。</p>
 */
@Service
public class GradeService {

    private static final String IN_PROGRESS = "IN_PROGRESS";
    private static final Set<String> STATUSES = Set.of(IN_PROGRESS, "SUBMITTED", "TIMEOUT_SUBMITTED");
    private static final Set<String> SORT_FIELDS = Set.of("score", "submitTime", "startTime");
    private static final Set<String> GRADING_STATUSES = Set.of("AUTO_COMPLETED", "PENDING_MANUAL", "GRADING", "COMPLETED");
    private static final Set<String> RELEASE_STATUSES = Set.of("NOT_READY", "READY", "PUBLISHED");

    private final ExamMapper examMapper;
    private final ExamRecordMapper examRecordMapper;
    private final AnswerRecordMapper answerRecordMapper;
    private final SysUserMapper sysUserMapper;
    private final ObjectMapper objectMapper;
    private final GradeStatisticsCalculator statisticsCalculator;
    private final FileStorageService fileStorageService;
    private final GradingScoreCalculator scoreCalculator;

    public GradeService(ExamMapper examMapper, ExamRecordMapper examRecordMapper,
            AnswerRecordMapper answerRecordMapper, SysUserMapper sysUserMapper, ObjectMapper objectMapper,
            GradeStatisticsCalculator statisticsCalculator, FileStorageService fileStorageService,
            GradingScoreCalculator scoreCalculator) {
        this.examMapper = examMapper;
        this.examRecordMapper = examRecordMapper;
        this.answerRecordMapper = answerRecordMapper;
        this.sysUserMapper = sysUserMapper;
        this.objectMapper = objectMapper;
        this.statisticsCalculator = statisticsCalculator;
        this.fileStorageService = fileStorageService;
        this.scoreCalculator = scoreCalculator;
    }

    /**
     * 教师查看本人发布考试的成绩列表。支持姓名、状态、分数区间、阅卷/发布状态筛选与成绩/时间排序。
     */
    @Transactional(readOnly = true)
    public PageResult<ExamRecordView> list(Long examId, int page, int size, String keyword, String status,
            BigDecimal minScore, BigDecimal maxScore, String sortBy, String order,
            String gradingStatus, String releaseStatus) {
        Exam exam = requireOwnedExam(examId);

        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 100);
        LambdaQueryWrapper<ExamRecord> query = buildRecordQuery(
                examId, keyword, status, minScore, maxScore, sortBy, order, gradingStatus, releaseStatus);
        if (query == null) {
            return new PageResult<>(safePage, safeSize, 0, List.of());
        }

        Page<ExamRecord> result = examRecordMapper.selectPage(new Page<>(safePage, safeSize), query);
        Map<Long, SysUser> students = loadStudents(result.getRecords());
        List<ExamRecordView> views = result.getRecords().stream()
                .map(record -> toView(exam, record, students.get(record.getStudentId())))
                .toList();
        return new PageResult<>(result.getCurrent(), result.getSize(), result.getTotal(), views);
    }

    /**
     * 教师查看单份答卷详情。逐题内容来自开考时冻结的 paper_snapshot。
     */
    @Transactional(readOnly = true)
    public ExamRecordDetail detail(Long examId, Long recordId) {
        Exam exam = requireOwnedExam(examId);
        ExamRecord record = examRecordMapper.selectById(recordId);
        if (record == null || !examId.equals(record.getExamId())) {
            throw new BusinessException(404, "考试记录不存在");
        }
        SysUser student = sysUserMapper.selectById(record.getStudentId());
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        Map<Long, AnswerRecord> answers = loadAnswers(recordId);
        boolean graded = !IN_PROGRESS.equals(record.getStatus());
        Map<Long, List<StudentAttachmentView>> attachmentViews = loadAttachmentViews(answers);

        List<ExamRecordQuestion> questions = snapshot.stream()
                .sorted(Comparator
                        .comparing((PaperSnapshotItem item) -> item.sortOrder() == null ? 0 : item.sortOrder())
                        .thenComparing(PaperSnapshotItem::questionId))
                .map(item -> toQuestion(item, answers.get(item.questionId()), graded,
                        attachmentViews.getOrDefault(item.questionId(), List.of())))
                .toList();

        BigDecimal paperTotalScore = snapshot.stream()
                .map(PaperSnapshotItem::score)
                .filter(score -> score != null)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal manualTotalScore = snapshot.stream()
                .filter(scoreCalculator::isManualItem)
                .map(item -> item.score() == null ? BigDecimal.ZERO : item.score())
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        int manualQuestionCount = (int) snapshot.stream().filter(scoreCalculator::isManualItem).count();
        int pendingManualCount = (int) snapshot.stream()
                .filter(scoreCalculator::isManualItem)
                .filter(item -> !scoreCalculator.isManualGraded(answers.get(item.questionId())))
                .count();

        return new ExamRecordDetail(
                record.getId(),
                record.getExamId(),
                exam.getTitle(),
                record.getPaperId(),
                paperTotalScore,
                record.getStudentId(),
                displayName(student),
                student == null ? "" : student.getUsername(),
                record.getStatus(),
                record.getStartTime(),
                record.getDeadline(),
                record.getSubmitTime(),
                record.getObjectiveScore(),
                record.getTotalScore(),
                record.getCorrectCount(),
                record.getWrongCount(),
                record.getUnansweredCount(),
                record.getQuestionCount(),
                questions,
                record.getSubjectiveScore() == null ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                        : record.getSubjectiveScore().setScale(2, RoundingMode.HALF_UP),
                normalizedGradingStatus(exam, record),
                normalizedReleaseStatus(exam, record),
                record.getReleasedAt(),
                record.getReleasedBy(),
                pendingManualCount,
                manualQuestionCount,
                manualTotalScore);
    }

    /**
     * 教师查看本人发布考试的统计。使用考试快照与现有阅卷结果聚合，不重新阅卷。
     */
    @Transactional(readOnly = true)
    public ExamStatistics statistics(Long examId) {
        Exam exam = requireOwnedExam(examId);
        List<ExamRecord> records = examRecordMapper.selectList(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getExamId, examId)
                .orderByAsc(ExamRecord::getId));
        List<PaperSnapshotItem> snapshot = parseSnapshot(exam.getPaperSnapshot());
        if (snapshot.isEmpty()) {
            snapshot = records.stream()
                    .map(record -> parseSnapshot(record.getPaperSnapshot()))
                    .filter(items -> !items.isEmpty())
                    .findFirst()
                    .orElse(List.of());
        }
        List<AnswerRecord> answers = records.isEmpty() ? List.of()
                : answerRecordMapper.selectList(Wrappers.<AnswerRecord>lambdaQuery()
                        .in(AnswerRecord::getExamRecordId,
                                records.stream().map(ExamRecord::getId).toList()));
        return statisticsCalculator.calculate(exam.getId(), exam.getTitle(), snapshot, records, answers);
    }

    /**
     * 构造成绩列表与导出共用的查询条件，保证筛选、排序口径一致。
     * 姓名无匹配时返回 null，调用方应按空结果处理。
     */
    LambdaQueryWrapper<ExamRecord> buildRecordQuery(Long examId, String keyword, String status,
            BigDecimal minScore, BigDecimal maxScore, String sortBy, String order) {
        return buildRecordQuery(examId, keyword, status, minScore, maxScore, sortBy, order, null, null);
    }

    LambdaQueryWrapper<ExamRecord> buildRecordQuery(Long examId, String keyword, String status,
            BigDecimal minScore, BigDecimal maxScore, String sortBy, String order,
            String gradingStatus, String releaseStatus) {
        String normalizedStatus = normalizeStatus(status);
        String normalizedGrading = normalizeGradingStatus(gradingStatus);
        String normalizedRelease = normalizeReleaseStatus(releaseStatus);
        String normalizedSort = normalizeSortBy(sortBy);
        boolean asc = "asc".equalsIgnoreCase(order);

        if ((minScore != null && minScore.signum() < 0) || (maxScore != null && maxScore.signum() < 0)) {
            throw new BusinessException(400, "分数区间不能为负数");
        }
        if (minScore != null && maxScore != null && minScore.compareTo(maxScore) > 0) {
            throw new BusinessException(400, "最低分不能大于最高分");
        }

        LambdaQueryWrapper<ExamRecord> query = Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getExamId, examId);
        if (normalizedStatus != null) {
            query.eq(ExamRecord::getStatus, normalizedStatus);
        }
        if (normalizedGrading != null) {
            query.eq(ExamRecord::getGradingStatus, normalizedGrading);
        }
        if (normalizedRelease != null) {
            query.eq(ExamRecord::getReleaseStatus, normalizedRelease);
        }
        if (StringUtils.hasText(keyword)) {
            String trimmed = keyword.trim();
            if (trimmed.length() > 50) {
                throw new BusinessException(400, "搜索关键字不能超过 50 个字符");
            }
            List<Long> studentIds = findStudentIds(trimmed);
            if (studentIds.isEmpty()) {
                return null;
            }
            query.in(ExamRecord::getStudentId, studentIds);
        }
        if (minScore != null) {
            query.ge(ExamRecord::getTotalScore, minScore);
        }
        if (maxScore != null) {
            query.le(ExamRecord::getTotalScore, maxScore);
        }
        applySort(query, normalizedSort, asc);
        return query;
    }

    Exam requireOwnedExam(Long examId) {
        Exam exam = examMapper.selectById(examId);
        if (exam == null || !SecurityUtils.currentUserId().equals(exam.getPublisherId())) {
            throw new BusinessException(404, "考试不存在");
        }
        return exam;
    }

    private String normalizeStatus(String status) {
        if (!StringUtils.hasText(status) || "ALL".equalsIgnoreCase(status.trim())) {
            return null;
        }
        String normalized = status.trim().toUpperCase(Locale.ROOT);
        if (!STATUSES.contains(normalized)) {
            throw new BusinessException(400, "交卷状态只能是 IN_PROGRESS、SUBMITTED 或 TIMEOUT_SUBMITTED");
        }
        return normalized;
    }

    private String normalizeSortBy(String sortBy) {
        if (!StringUtils.hasText(sortBy)) {
            return "submitTime";
        }
        String normalized = sortBy.trim();
        if (!SORT_FIELDS.contains(normalized)) {
            throw new BusinessException(400, "排序字段只能是 score、submitTime 或 startTime");
        }
        return normalized;
    }

    private String normalizeGradingStatus(String gradingStatus) {
        if (!StringUtils.hasText(gradingStatus) || "ALL".equalsIgnoreCase(gradingStatus.trim())) {
            return null;
        }
        String normalized = gradingStatus.trim().toUpperCase(Locale.ROOT);
        if (!GRADING_STATUSES.contains(normalized)) {
            throw new BusinessException(400, "阅卷状态只能是 AUTO_COMPLETED、PENDING_MANUAL、GRADING 或 COMPLETED");
        }
        return normalized;
    }

    private String normalizeReleaseStatus(String releaseStatus) {
        if (!StringUtils.hasText(releaseStatus) || "ALL".equalsIgnoreCase(releaseStatus.trim())) {
            return null;
        }
        String normalized = releaseStatus.trim().toUpperCase(Locale.ROOT);
        if (!RELEASE_STATUSES.contains(normalized)) {
            throw new BusinessException(400, "发布状态只能是 NOT_READY、READY 或 PUBLISHED");
        }
        return normalized;
    }

    private void applySort(LambdaQueryWrapper<ExamRecord> query, String sortBy, boolean asc) {
        switch (sortBy) {
            case "score" -> {
                if (asc) {
                    query.orderByAsc(ExamRecord::getTotalScore);
                } else {
                    query.orderByDesc(ExamRecord::getTotalScore);
                }
            }
            case "startTime" -> {
                if (asc) {
                    query.orderByAsc(ExamRecord::getStartTime);
                } else {
                    query.orderByDesc(ExamRecord::getStartTime);
                }
            }
            default -> {
                if (asc) {
                    query.orderByAsc(ExamRecord::getSubmitTime);
                } else {
                    query.orderByDesc(ExamRecord::getSubmitTime);
                }
            }
        }
        query.orderByDesc(ExamRecord::getId);
    }

    private List<Long> findStudentIds(String keyword) {
        return sysUserMapper.selectList(Wrappers.<SysUser>lambdaQuery()
                .eq(SysUser::getRole, "STUDENT")
                .and(wrapper -> wrapper.like(SysUser::getRealName, keyword)
                        .or()
                        .like(SysUser::getUsername, keyword)))
                .stream()
                .map(SysUser::getId)
                .toList();
    }

    Map<Long, SysUser> loadStudents(List<ExamRecord> records) {
        List<Long> ids = records.stream().map(ExamRecord::getStudentId).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        return sysUserMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(SysUser::getId, Function.identity()));
    }

    private Map<Long, AnswerRecord> loadAnswers(Long recordId) {
        return answerRecordMapper.selectList(Wrappers.<AnswerRecord>lambdaQuery()
                        .eq(AnswerRecord::getExamRecordId, recordId))
                .stream()
                .collect(Collectors.toMap(AnswerRecord::getQuestionId, Function.identity(), (left, right) -> left));
    }

    List<PaperSnapshotItem> parseSnapshot(String snapshot) {
        if (!StringUtils.hasText(snapshot)) {
            return List.of();
        }
        try {
            return objectMapper.readValue(snapshot, new TypeReference<List<PaperSnapshotItem>>() {
            });
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "试卷快照解析失败");
        }
    }

    ExamRecordView toView(Exam exam, ExamRecord record, SysUser student) {
        return new ExamRecordView(
                record.getId(),
                record.getExamId(),
                exam.getTitle(),
                record.getStudentId(),
                displayName(student),
                student == null ? "" : student.getUsername(),
                record.getStatus(),
                record.getStartTime(),
                record.getDeadline(),
                record.getSubmitTime(),
                record.getObjectiveScore(),
                record.getTotalScore(),
                record.getCorrectCount(),
                record.getWrongCount(),
                record.getUnansweredCount(),
                record.getQuestionCount(),
                record.getSubjectiveScore() == null ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                        : record.getSubjectiveScore().setScale(2, RoundingMode.HALF_UP),
                normalizedGradingStatus(exam, record),
                normalizedReleaseStatus(exam, record),
                record.getReleasedAt(),
                record.getReleasedBy());
    }

    private ExamRecordQuestion toQuestion(PaperSnapshotItem item, AnswerRecord answer, boolean graded,
            List<StudentAttachmentView> attachments) {
        boolean manual = scoreCalculator.isManualItem(item);
        String gradingStatus = answer != null && StringUtils.hasText(answer.getGradingStatus())
                ? answer.getGradingStatus().trim().toUpperCase(Locale.ROOT)
                : (manual ? "PENDING_MANUAL" : "AUTO_GRADED");
        Boolean isCorrect = null;
        BigDecimal score = null;
        boolean effectiveGraded = graded && (!manual || "GRADED_MANUAL".equals(gradingStatus));
        if (effectiveGraded) {
            isCorrect = answer != null && Integer.valueOf(1).equals(answer.getIsCorrect());
            score = answer == null || answer.getScore() == null ? BigDecimal.ZERO : answer.getScore();
        }
        JsonNode answerJson = parseAnswerJson(answer == null ? null : answer.getAnswerJson());
        return new ExamRecordQuestion(
                item.questionId(),
                item.type(),
                item.content(),
                item.options(),
                answer == null || answer.getAnswer() == null ? "" : answer.getAnswer(),
                teacherCorrectAnswer(item),
                isCorrect,
                score,
                item.score(),
                item.sortOrder() == null ? 0 : item.sortOrder(),
                item.analysis(),
                item.effectiveGradingMode(),
                answer == null ? null : answer.getAnswerText(),
                answerJson,
                attachments,
                gradingStatus,
                answer == null ? null : answer.getGradedBy(),
                answer == null ? null : answer.getGradedAt(),
                answer == null ? null : answer.getGraderComment(),
                item.answerConfig(),
                scoreCalculator.isAnswered(item, answer));
    }

    private String normalizedGradingStatus(Exam exam, ExamRecord record) {
        if (StringUtils.hasText(record.getGradingStatus())) {
            return record.getGradingStatus().trim().toUpperCase(Locale.ROOT);
        }
        if (IN_PROGRESS.equals(record.getStatus())) {
            return null;
        }
        return hasManualExam(exam, record) ? "PENDING_MANUAL" : "AUTO_COMPLETED";
    }

    private String normalizedReleaseStatus(Exam exam, ExamRecord record) {
        if (StringUtils.hasText(record.getReleaseStatus())) {
            return record.getReleaseStatus().trim().toUpperCase(Locale.ROOT);
        }
        if (IN_PROGRESS.equals(record.getStatus())) {
            return "NOT_READY";
        }
        return hasManualExam(exam, record) ? "NOT_READY" : "PUBLISHED";
    }

    private boolean hasManualExam(Exam exam, ExamRecord record) {
        if (exam != null && exam.getManualQuestionCount() != null && exam.getManualQuestionCount() > 0) {
            return true;
        }
        try {
            return parseSnapshot(record.getPaperSnapshot()).stream().anyMatch(scoreCalculator::isManualItem);
        } catch (RuntimeException exception) {
            return false;
        }
    }

    private Map<Long, List<StudentAttachmentView>> loadAttachmentViews(Map<Long, AnswerRecord> answers) {
        Map<Long, List<StudentAttachmentView>> grouped = new LinkedHashMap<>();
        for (AnswerRecord answer : answers.values()) {
            if (answer == null || answer.getId() == null) {
                continue;
            }
            List<StudentAttachmentView> views = new ArrayList<>();
            for (FileStorageService.AttachmentFile item : fileStorageService.listAttachmentsForAnswer(answer.getId())) {
                if (item == null || item.file() == null) {
                    continue;
                }
                FileObject file = item.file();
                if (!FileStorageService.STATUS_BOUND.equals(file.getStatus())
                        || StringUtils.hasText(file.getStatus()) && "DELETED".equals(file.getStatus())) {
                    continue;
                }
                views.add(new StudentAttachmentView(
                        file.getFileKey(),
                        file.getFileKind(),
                        file.getOriginalName(),
                        file.getContentType(),
                        file.getSizeBytes()));
            }
            if (!views.isEmpty()) {
                grouped.put(answer.getQuestionId(), views);
            }
        }
        return grouped;
    }

    private JsonNode parseAnswerJson(String answerJson) {
        if (!StringUtils.hasText(answerJson)) {
            return null;
        }
        try {
            return objectMapper.readTree(answerJson);
        } catch (JsonProcessingException exception) {
            return null;
        }
    }

    private String teacherCorrectAnswer(PaperSnapshotItem item) {
        if (item == null) {
            return "";
        }
        QuestionType type = QuestionType.fromCodeOrNull(item.type());
        if (type == null || type.isLegacyObjective()) {
            return item.answer() == null ? "" : item.answer();
        }
        JsonNode config = item.answerConfig();
        if (type == QuestionType.FILL && config != null && config.path("blanks").isArray()) {
            List<String> parts = new ArrayList<>();
            for (JsonNode blank : config.path("blanks")) {
                String no = blank.path("no").asText("?");
                List<String> answers = new ArrayList<>();
                if (blank.path("acceptAnswers").isArray()) {
                    for (JsonNode answer : blank.path("acceptAnswers")) {
                        if (answer.isTextual()) {
                            answers.add(answer.asText());
                        }
                    }
                }
                parts.add("空" + no + "：" + String.join(" / ", answers));
            }
            if (!parts.isEmpty()) {
                return String.join("；", parts);
            }
        }
        if (config != null && config.hasNonNull("referenceAnswer")
                && StringUtils.hasText(config.get("referenceAnswer").asText())) {
            return config.get("referenceAnswer").asText();
        }
        return item.answer() == null ? "" : item.answer();
    }

    private String displayName(SysUser student) {
        if (student == null) {
            return "未知学生";
        }
        return StringUtils.hasText(student.getRealName()) ? student.getRealName() : student.getUsername();
    }
}
