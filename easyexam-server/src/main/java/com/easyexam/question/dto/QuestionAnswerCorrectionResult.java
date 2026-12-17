package com.easyexam.question.dto;

/**
 * 标准答案更正与自动重算结果汇总。
 */
public record QuestionAnswerCorrectionResult(
        Long questionId,
        String oldAnswer,
        String newAnswer,
        int affectedExamCount,
        int affectedRecordCount,
        int regradedRecordCount,
        int changedRecordCount
) {
}