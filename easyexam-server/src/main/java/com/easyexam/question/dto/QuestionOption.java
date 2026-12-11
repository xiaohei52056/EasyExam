package com.easyexam.question.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record QuestionOption(
        @NotBlank(message = "选项标识不能为空")
        @Pattern(regexp = "[A-Ha-h]", message = "选项标识只能是 A-H")
        String key,

        @NotBlank(message = "选项内容不能为空")
        @Size(max = 500, message = "选项内容不能超过 500 个字符")
        String text
) {
}
