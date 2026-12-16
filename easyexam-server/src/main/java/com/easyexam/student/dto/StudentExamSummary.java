package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 考试大厅摘要。gradingStatus/releaseStatus 仅在已交卷记录上返回，供卡片展示待阅卷/待发布/已出分。
 */
public record StudentExamSummary(
        Long examId,
        String title,
        String paperTitle,
        String subjectName,
        LocalDateTime startTime,
        LocalDateTime endTime,
        Integer durationMinutes,
        BigDecimal totalScore,
        Integer questionCount,
        String examStatus,
        String state,
        Long recordId,
        String recordStatus,
        LocalDateTime deadline,
        Long remainingSeconds,
        String gradingStatus,
        String releaseStatus
) {
    /** V1.0 兼容构造器。 */
    public StudentExamSummary(
            Long examId,
            String title,
            String paperTitle,
            String subjectName,
            LocalDateTime startTime,
            LocalDateTime endTime,
            Integer durationMinutes,
            BigDecimal totalScore,
            Integer questionCount,
            String examStatus,
            String state,
            Long recordId,
            String recordStatus,
            LocalDateTime deadline,
            Long remainingSeconds
    ) {
        this(examId, title, paperTitle, subjectName, startTime, endTime, durationMinutes,
                totalScore, questionCount, examStatus, state, recordId, recordStatus, deadline, remainingSeconds,
                null, null);
    }
}