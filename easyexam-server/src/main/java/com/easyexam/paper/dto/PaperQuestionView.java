package com.easyexam.paper.dto;

import java.math.BigDecimal;
import java.util.List;

import com.easyexam.question.dto.QuestionOption;

public record PaperQuestionView(
        Long questionId,
        String type,
        String content,
        List<QuestionOption> options,
        String answer,
        String analysis,
        Integer difficulty,
        BigDecimal defaultScore,
        BigDecimal score,
        Integer sortOrder
) {
}
