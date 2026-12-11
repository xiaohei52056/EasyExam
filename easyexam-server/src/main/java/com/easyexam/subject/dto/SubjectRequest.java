package com.easyexam.subject.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record SubjectRequest(
        @NotBlank(message = "课程名称不能为空")
        @Size(max = 100, message = "课程名称不能超过 100 个字符")
        String name,

        @NotBlank(message = "课程编码不能为空")
        @Size(min = 2, max = 50, message = "课程编码长度应为 2-50 个字符")
        @Pattern(regexp = "[A-Za-z0-9_-]+", message = "课程编码只能包含字母、数字、下划线和短横线")
        String code,

        @Size(max = 500, message = "课程描述不能超过 500 个字符")
        String description,

        @Min(value = 0, message = "课程状态只能是 0 或 1")
        @Max(value = 1, message = "课程状态只能是 0 或 1")
        Integer status
) {
}
