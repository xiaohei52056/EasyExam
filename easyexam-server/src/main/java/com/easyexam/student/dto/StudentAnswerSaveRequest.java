package com.easyexam.student.dto;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonAnySetter;
import com.fasterxml.jackson.databind.JsonNode;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * 学生保存答案请求（V1.1 七题型统一协议）。
 *
 * <p>旧三题型继续使用 answer；FILL 使用 answerJson.blanks；SHORT 使用 answerText；
 * MEDIA 使用 answerText + attachmentKeys；CODE 使用 answerJson.language + answerText。
 * 未知字段与教师控制字段（score/gradingStatus/correctAnswer/gradedBy 等）一律拒绝。</p>
 */
public record StudentAnswerSaveRequest(
        @NotEmpty(message = "答案列表不能为空")
        @Size(max = 100, message = "一次最多保存 100 道题")
        @Valid
        List<AnswerItem> answers
) {
    @JsonAnySetter
    public void rejectUnknownField(String name, Object value) {
        throw new IllegalArgumentException("不支持的请求字段：" + name);
    }

    public record AnswerItem(
            @NotNull(message = "题目 ID 不能为空")
            Long questionId,
            @Size(max = 255, message = "答案不能超过 255 个字符")
            String answer,
            @Size(max = 20000, message = "作答文本不能超过 20000 个字符")
            String answerText,
            JsonNode answerJson,
            @Size(max = 10, message = "附件数量不能超过 10 个")
            List<String> attachmentKeys
    ) {
        /** V1.0 兼容构造器：旧三题型只需 questionId + answer。 */
        public AnswerItem(Long questionId, String answer) {
            this(questionId, answer, null, null, null);
        }

        @JsonAnySetter
        public void rejectUnknownField(String name, Object value) {
            throw new IllegalArgumentException("不支持的答案字段：" + name);
        }
    }
}