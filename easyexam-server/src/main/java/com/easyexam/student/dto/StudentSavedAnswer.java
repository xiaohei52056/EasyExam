package com.easyexam.student.dto;

import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * 保存答案后回显学生自己的作答。旧字段 selectedAnswer/answered 保留，新字段仅回显学生提交内容。
 */
public record StudentSavedAnswer(
        Long questionId,
        String selectedAnswer,
        boolean answered,
        String type,
        String answerText,
        JsonNode answerJson,
        List<String> attachmentKeys
) {
    public StudentSavedAnswer(Long questionId, String selectedAnswer, boolean answered) {
        this(questionId, selectedAnswer, answered, null, null, null, List.of());
    }

    public StudentSavedAnswer {
        attachmentKeys = attachmentKeys == null ? List.of() : List.copyOf(attachmentKeys);
    }
}