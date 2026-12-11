package com.easyexam.question.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record QuestionView(
        Long id,
        Long subjectId,
        String subjectName,
        String type,
        String content,
        List<QuestionOption> options,
        String answer,
        String analysis,
        Integer difficulty,
        BigDecimal defaultScore,
        Long creatorId,
        Integer status,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
