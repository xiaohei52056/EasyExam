package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 学生成绩汇总（result / history / submit 共用）。
 *
 * <p>未发布（releaseStatus != PUBLISHED）时，分数字段与统计字段为 null，仅保留状态字段；
 * 是否掩码由后端服务决定，前端不得自行推断。</p>
 */
public record StudentResult(
        Long recordId,
        Long examId,
        String examTitle,
        String status,
        LocalDateTime startTime,
        LocalDateTime deadline,
        LocalDateTime submitTime,
        BigDecimal objectiveScore,
        BigDecimal totalScore,
        Integer correctCount,
        Integer wrongCount,
        Integer unansweredCount,
        Integer questionCount,
        String gradingStatus,
        String releaseStatus,
        BigDecimal subjectiveScore,
        Boolean hasManualQuestions
) {
    /** V1.0 兼容构造器：旧客户端/旧测试默认视为纯客观已发布成绩。 */
    public StudentResult(
            Long recordId,
            Long examId,
            String examTitle,
            String status,
            LocalDateTime startTime,
            LocalDateTime deadline,
            LocalDateTime submitTime,
            BigDecimal objectiveScore,
            BigDecimal totalScore,
            Integer correctCount,
            Integer wrongCount,
            Integer unansweredCount,
            Integer questionCount
    ) {
        this(recordId, examId, examTitle, status, startTime, deadline, submitTime,
                objectiveScore, totalScore, correctCount, wrongCount, unansweredCount, questionCount,
                "AUTO_COMPLETED", "PUBLISHED", BigDecimal.ZERO, false);
    }
}