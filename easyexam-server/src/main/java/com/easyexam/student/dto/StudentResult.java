package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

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
        Integer questionCount
) {
}
