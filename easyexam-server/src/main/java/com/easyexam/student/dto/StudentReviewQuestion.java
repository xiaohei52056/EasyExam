package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.easyexam.question.dto.QuestionOption;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * 历史答题详情中的一道题（仅成绩已发布后返回）。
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
        String answerStatus,
        String gradingMode,
        String answerText,
        JsonNode answerJson,
        List<StudentAttachmentView> attachments,
        List<StudentFillBlankResult> blankResults,
        String gradingStatus,
        String graderComment,
        LocalDateTime gradedAt
) {
    /** V1.0 兼容构造器。 */
    public StudentReviewQuestion(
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
        this(questionId, questionNo, questionType, questionContent, options, studentAnswer, correctAnswer,
                isCorrect, earnedScore, totalScore, analysis, answerStatus,
                null, null, null, List.of(), null, null, null, null);
    }

    public StudentReviewQuestion {
        attachments = attachments == null ? List.of() : List.copyOf(attachments);
    }
}