package com.easyexam.grade.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 教师人工阅卷中心考试概览。所有统计均从真实 exam_record 计算。
 */
public record GradingExamSummary(
        Long examId,
        String examTitle,
        String subjectName,
        String status,
        LocalDateTime endTime,
        Integer manualQuestionCount,
        BigDecimal manualTotalScore,
        Integer recordCount,
        Integer submittedCount,
        Integer pendingManualCount,
        Integer gradingCount,
        Integer completedCount,
        Integer readyToReleaseCount,
        Integer publishedCount,
        Integer unreleasedCount
) {
}