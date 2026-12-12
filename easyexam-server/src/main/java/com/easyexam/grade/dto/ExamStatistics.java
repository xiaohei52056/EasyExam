package com.easyexam.grade.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 考试成绩统计 DTO，供 D3-B 使用。D3-A 阶段只定义结构，不提供接口。
 */
public record ExamStatistics(
        Long examId,
        String examTitle,
        BigDecimal paperTotalScore,
        Integer recordCount,
        Integer submittedCount,
        Integer timeoutCount,
        Integer inProgressCount,
        BigDecimal avgScore,
        BigDecimal maxScore,
        BigDecimal minScore,
        BigDecimal passRate,
        BigDecimal excellentRate,
        List<ScoreBucket> scoreBuckets
) {
}
