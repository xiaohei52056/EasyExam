package com.easyexam.exam.dto;

import java.time.LocalDateTime;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ExamRequest(
        @NotNull(message = "请选择试卷")
        Long paperId,

        @NotBlank(message = "考试标题不能为空")
        @Size(max = 200, message = "考试标题不能超过 200 个字符")
        String title,

        @Size(max = 500, message = "考试说明不能超过 500 个字符")
        String description,

        @NotNull(message = "请选择开始时间")
        LocalDateTime startTime,

        @NotNull(message = "请选择结束时间")
        LocalDateTime endTime,

        @NotNull(message = "请填写考试时长")
        @Min(value = 1, message = "考试时长至少 1 分钟")
        @Max(value = 600, message = "考试时长不能超过 600 分钟")
        Integer durationMinutes
) {
}
