package com.easyexam.grade.dto;

import java.math.BigDecimal;

import com.fasterxml.jackson.annotation.JsonAnySetter;

/**
 * 教师人工评分请求。仅接受 score 与 comment，未知字段拒绝。
 * 得分精度由服务层统一校验为最多两位小数（HALF_UP）。
 */
public record ManualGradeRequest(
        BigDecimal score,
        String comment
) {
    @JsonAnySetter
    public void rejectUnknownField(String name, Object value) {
        throw new IllegalArgumentException("不支持的请求字段：" + name);
    }
}