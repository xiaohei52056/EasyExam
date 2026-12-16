package com.easyexam.exam.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record ExamView(
        Long id,
        Long paperId,
        String paperTitle,
        Long subjectId,
        String subjectName,
        String title,
        String description,
        LocalDateTime startTime,
        LocalDateTime endTime,
        Integer durationMinutes,
        String status,
        Long publisherId,
        LocalDateTime publishedAt,
        BigDecimal paperTotalScore,
        Integer paperQuestionCount,
        boolean hasSnapshot,
        Integer manualQuestionCount,
        BigDecimal manualTotalScore,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}