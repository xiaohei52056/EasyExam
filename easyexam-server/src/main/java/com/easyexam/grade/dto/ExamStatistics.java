package com.easyexam.grade.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 考试成绩统计 DTO（Day 3-B）。
 *
 * <p>比率字段均为百分制数值（例如 50.00 表示 50%）。没有有效成绩或没有作答时返回 null，
 * 不用 0 冒充“无数据”。</p>
 */
public record ExamStatistics(
        Long examId,
        String examTitle,
        BigDecimal paperTotalScore,
        Integer recordCount,
        Integer submittedCount,
        Integer unsubmittedCount,
        Integer timeoutCount,
        BigDecimal avgScore,
        BigDecimal maxScore,
        BigDecimal minScore,
        BigDecimal passScore,
        BigDecimal excellentScore,
        BigDecimal passRate,
        BigDecimal excellentRate,
        List<ScoreBucket> scoreBuckets,
        List<QuestionStatistics> questions
) {
}
