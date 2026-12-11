package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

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
        Long remainingSeconds
) {
}
