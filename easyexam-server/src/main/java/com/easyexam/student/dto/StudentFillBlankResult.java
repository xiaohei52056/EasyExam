package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 历史答题详情中的逐空结果（仅已发布成绩的 FILL 题返回）。
 */
public record StudentFillBlankResult(
        Integer no,
        String studentValue,
        boolean correct,
        List<String> acceptedAnswers
) {
    public StudentFillBlankResult {
        acceptedAnswers = acceptedAnswers == null ? List.of() : List.copyOf(acceptedAnswers);
    }
}