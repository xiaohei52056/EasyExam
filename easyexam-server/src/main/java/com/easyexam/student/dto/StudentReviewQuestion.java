package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.util.List;

import com.easyexam.question.dto.QuestionOption;

/**
 * 历史答题详情中的一道题。
 * studentAnswer / correctAnswer / isCorrect / earnedScore 只允许出现在 review 响应。
 */
public record StudentReviewQuestion(
        Long questionId,
        Integer questionNo,
        String questionType,
        String questionContent,
        List<QuestionOption> options,
        String studentAnswer,
        String correctAnswer,
        Boolean isCorrect,
        BigDecimal earnedScore,
        BigDecimal totalScore,
        String analysis,
        String answerStatus
) {
}
