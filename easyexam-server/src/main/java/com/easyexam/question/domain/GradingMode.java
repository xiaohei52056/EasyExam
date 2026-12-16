package com.easyexam.question.domain;

import java.util.Locale;

import com.easyexam.common.BusinessException;

/**
 * 阅卷模式。AUTO 表示服务端自动判分，MANUAL 表示提交后进入人工阅卷。
 */
public enum GradingMode {
    AUTO,
    MANUAL;

    public static GradingMode fromCode(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new BusinessException(400, "阅卷模式不能为空");
        }
        try {
            return valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(400, "阅卷模式只能是 AUTO 或 MANUAL");
        }
    }
}