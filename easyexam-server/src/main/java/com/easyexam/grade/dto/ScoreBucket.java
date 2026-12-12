package com.easyexam.grade.dto;

import java.math.BigDecimal;

/**
 * 分数段。
 */
public record ScoreBucket(
        String label,
        BigDecimal min,
        BigDecimal max,
        Integer count
) {
}
