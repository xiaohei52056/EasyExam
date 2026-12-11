package com.easyexam.paper.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record PaperView(
        Long id,
        Long subjectId,
        String subjectName,
        String title,
        String description,
        BigDecimal totalScore,
        Integer questionCount,
        Integer durationMinutes,
        Long creatorId,
        String status,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        List<PaperQuestionView> questions
) {
}
