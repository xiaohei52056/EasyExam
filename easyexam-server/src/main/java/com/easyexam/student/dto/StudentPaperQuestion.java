package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.util.List;

import com.easyexam.question.dto.QuestionOption;

/**
 * 学生答题页看到的题目。刻意不包含标准答案、解析和内部阅卷字段。
 */
public record StudentPaperQuestion(
        Long questionId,
        String type,
        String content,
        List<QuestionOption> options,
        BigDecimal score,
        Integer sortOrder,
        String selectedAnswer,
        boolean answered
) {
}
