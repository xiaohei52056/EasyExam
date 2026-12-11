package com.easyexam.student.dto;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record StudentAnswerSaveRequest(
        @NotEmpty(message = "答案列表不能为空")
        @Size(max = 100, message = "一次最多保存 100 道题")
        @Valid
        List<AnswerItem> answers
) {
    public record AnswerItem(
            @NotNull(message = "题目 ID 不能为空")
            Long questionId,
            @Size(max = 255, message = "答案不能超过 255 个字符")
            String answer
    ) {
    }
}
