package com.easyexam.paper.dto;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

public record PaperQuestionRequest(
        @NotNull(message = "请选择题目")
        Long questionId,

        @NotNull(message = "请填写题目分值")
        @DecimalMin(value = "0.01", message = "题目分值必须大于 0")
        @Digits(integer = 3, fraction = 2, message = "题目分值最多 3 位整数、2 位小数")
        BigDecimal score
) {
}
