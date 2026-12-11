package com.easyexam.exam.dto;

import java.math.BigDecimal;
import java.util.List;

import com.easyexam.question.dto.QuestionOption;

public record PaperSnapshotItem(
        Long questionId,
        String type,
        String content,
        List<QuestionOption> options,
        String answer,
        String analysis,
        Integer difficulty,
        BigDecimal score,
        Integer sortOrder
) {
}
