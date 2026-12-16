package com.easyexam.question.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;

public record QuestionView(
        Long id,
        Long subjectId,
        String subjectName,
        String type,
        String gradingMode,
        String content,
        List<QuestionOption> options,
        String answer,
        JsonNode answerConfig,
        String analysis,
        Integer difficulty,
        BigDecimal defaultScore,
        Long creatorId,
        Integer status,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}