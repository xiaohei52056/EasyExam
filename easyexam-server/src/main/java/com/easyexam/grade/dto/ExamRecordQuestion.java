package com.easyexam.grade.dto;

import java.math.BigDecimal;
import java.util.List;

import com.easyexam.question.dto.QuestionOption;

/**
 * 教师端答卷详情的逐题明细。
 *
 * <p>isCorrect / score 在 IN_PROGRESS 状态下为 null，避免把未阅卷的默认值误当成真实成绩。</p>
 */
public record ExamRecordQuestion(
        Long questionId,
        String type,
        String content,
        List<QuestionOption> options,
        String studentAnswer,
        String correctAnswer,
        Boolean isCorrect,
        BigDecimal score,
        BigDecimal questionScore,
        Integer sortOrder,
        String analysis
) {
}
