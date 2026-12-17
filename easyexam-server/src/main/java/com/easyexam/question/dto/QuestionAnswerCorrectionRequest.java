package com.easyexam.question.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 仅更正客观题（单选、多选、判断）的标准答案，不修改题干、选项、解析与分值。
 */
public record QuestionAnswerCorrectionRequest(
        @NotBlank(message = "标准答案不能为空")
        @Size(max = 255, message = "标准答案过长")
        String answer
) {
}