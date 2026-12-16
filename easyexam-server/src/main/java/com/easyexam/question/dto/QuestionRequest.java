package com.easyexam.question.dto;

import java.math.BigDecimal;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record QuestionRequest(
        @NotNull(message = "请选择所属课程")
        Long subjectId,

        @NotBlank(message = "请选择题型")
        String type,

        @Size(max = 20, message = "阅卷模式不能超过 20 个字符")
        String gradingMode,

        @NotBlank(message = "题干不能为空")
        @Size(max = 5000, message = "题干不能超过 5000 个字符")
        String content,

        @Valid
        List<QuestionOption> options,

        // 旧三题型继续由 Service 强制校验非空；新题型的 answer 由服务端生成兼容摘要。
        @Size(max = 255, message = "标准答案不能超过 255 个字符")
        String answer,

        // 新题型版本化配置；旧三题型必须为空。
        JsonNode answerConfig,

        @Size(max = 2000, message = "解析不能超过 2000 个字符")
        String analysis,

        @NotNull(message = "请选择难度")
        @Min(value = 1, message = "难度只能是 1-5")
        @Max(value = 5, message = "难度只能是 1-5")
        Integer difficulty,

        @NotNull(message = "请填写默认分值")
        @DecimalMin(value = "0.01", message = "默认分值必须大于 0")
        @Digits(integer = 3, fraction = 2, message = "默认分值最多 3 位整数、2 位小数")
        BigDecimal defaultScore,

        @Min(value = 0, message = "状态只能是 0 或 1")
        @Max(value = 1, message = "状态只能是 0 或 1")
        Integer status
) {
}