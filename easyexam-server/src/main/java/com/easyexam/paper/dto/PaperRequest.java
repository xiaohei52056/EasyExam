package com.easyexam.paper.dto;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record PaperRequest(
        @NotNull(message = "请选择所属课程")
        Long subjectId,

        @NotBlank(message = "试卷标题不能为空")
        @Size(max = 200, message = "试卷标题不能超过 200 个字符")
        String title,

        @Size(max = 500, message = "试卷说明不能超过 500 个字符")
        String description,

        @NotNull(message = "请填写考试时长")
        @Min(value = 1, message = "考试时长至少 1 分钟")
        @Max(value = 600, message = "考试时长不能超过 600 分钟")
        Integer durationMinutes,

        @Valid
        @NotEmpty(message = "请至少选择一道题目")
        @Size(max = 200, message = "单套试卷最多 200 道题")
        List<PaperQuestionRequest> questions
) {
}
