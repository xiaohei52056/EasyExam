package com.easyexam.question.domain;

/**
 * 简答题/论述题 answerConfig（version=1）。参考要点与评分细则至少填写一项。
 */
public record ShortAnswerConfig(
        int version,
        String referenceAnswer,
        String rubric,
        int minWords,
        int maxWords
) {
}