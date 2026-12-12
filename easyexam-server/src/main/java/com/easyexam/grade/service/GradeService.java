package com.easyexam.grade.service;

import java.math.BigDecimal;
import java.util.Comparator;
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
import com.easyexam.grade.dto.ExamRecordDetail;
import com.easyexam.grade.dto.ExamRecordQuestion;
import com.easyexam.grade.dto.ExamRecordView;
import com.easyexam.grade.dto.ExamStatistics;
import com.easyexam.security.SecurityUtils;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.user.entity.SysUser;
import com.easyexam.user.mapper.SysUserMapper;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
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

    private final ExamMapper examMapper;
    private final ExamRecordMapper examRecordMapper;
    private final AnswerRecordMapper answerRecordMapper;
    private final SysUserMapper sysUserMapper;
    private final ObjectMapper objectMapper;
    private final GradeStatisticsCalculator statisticsCalculator;

    public GradeService(ExamMapper examMapper, ExamRecordMapper examRecordMapper,
            AnswerRecordMapper answerRecordMapper, SysUserMapper sysUserMapper, ObjectMapper objectMapper,
            GradeStatisticsCalculator statisticsCalculator) {
        this.examMapper = examMapper;
        this.examRecordMapper = examRecordMapper;
        this.answerRecordMapper = answerRecordMapper;
        this.sysUserMapper = sysUserMapper;
        this.objectMapper = objectMapper;
        this.statisticsCalculator = statisticsCalculator;
    }

    /**
     * 教师查看本人发布考试的成绩列表。支持姓名、状态、分数区间筛选与成绩/时间排序。
     */
    @Transactional(readOnly = true)
    public PageResult<ExamRecordView> list(Long examId, int page, int size, String keyword, String status,
            BigDecimal minScore, BigDecimal maxScore, String sortBy, String order) {
        Exam exam = requireOwnedExam(examId);

        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 100);
        LambdaQueryWrapper<ExamRecord> query = buildRecordQuery(
                examId, keyword, status, minScore, maxScore, sortBy, order);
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

        List<ExamRecordQuestion> questions = snapshot.stream()
                .sorted(Comparator
                        .comparing((PaperSnapshotItem item) -> item.sortOrder() == null ? 0 : item.sortOrder())
                        .thenComparing(PaperSnapshotItem::questionId))
                .map(item -> toQuestion(item, answers.get(item.questionId()), graded))
                .toList();

        BigDecimal paperTotalScore = snapshot.stream()
                .map(PaperSnapshotItem::score)
                .filter(score -> score != null)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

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
                questions);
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
        String normalizedStatus = normalizeStatus(status);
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
                record.getQuestionCount());
    }

    private ExamRecordQuestion toQuestion(PaperSnapshotItem item, AnswerRecord answer, boolean graded) {
        Boolean isCorrect = null;
        BigDecimal score = null;
        if (graded) {
            isCorrect = answer != null && Integer.valueOf(1).equals(answer.getIsCorrect());
            score = answer == null || answer.getScore() == null ? BigDecimal.ZERO : answer.getScore();
        }
        return new ExamRecordQuestion(
                item.questionId(),
                item.type(),
                item.content(),
                item.options(),
                answer == null || answer.getAnswer() == null ? "" : answer.getAnswer(),
                item.answer(),
                isCorrect,
                score,
                item.score(),
                item.sortOrder() == null ? 0 : item.sortOrder(),
                item.analysis());
    }

    private String displayName(SysUser student) {
        if (student == null) {
            return "未知学生";
        }
        return StringUtils.hasText(student.getRealName()) ? student.getRealName() : student.getUsername();
    }
}
