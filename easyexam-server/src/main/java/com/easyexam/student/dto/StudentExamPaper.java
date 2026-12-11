package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record StudentExamPaper(
        Long recordId,
        Long examId,
        String examTitle,
        String paperTitle,
        LocalDateTime startTime,
        LocalDateTime deadline,
        LocalDateTime serverTime,
        Long remainingSeconds,
        Integer questionCount,
        Integer answeredCount,
        Integer unansweredCount,
        BigDecimal totalScore,
        String status,
        List<StudentPaperQuestion> questions
) {
}
