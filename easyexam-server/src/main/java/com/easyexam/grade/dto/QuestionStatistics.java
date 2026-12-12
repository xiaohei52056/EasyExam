package com.easyexam.grade.dto;

import java.math.BigDecimal;

/**
 * 单题正确率统计。只包含编号、题型和人数，不含题干、标准答案或解析。
 */
public record QuestionStatistics(
        Long questionId,
        Integer questionNo,
        String type,
        Integer answeredCount,
        Integer correctCount,
        BigDecimal correctRate
) {
}
