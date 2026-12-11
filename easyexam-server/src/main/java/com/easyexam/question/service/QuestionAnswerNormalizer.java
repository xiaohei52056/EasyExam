package com.easyexam.question.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import com.easyexam.common.BusinessException;
import com.easyexam.question.dto.QuestionOption;

/**
 * 题库答案与选项的归一化规则，教师端和学生端共用同一套口径。
 */
public final class QuestionAnswerNormalizer {

    private QuestionAnswerNormalizer() {
    }

    public static List<QuestionOption> normalizeOptions(List<QuestionOption> options) {
        if (options == null || options.size() < 2) {
            throw new BusinessException(400, "选择题至少需要 2 个选项");
        }
        if (options.size() > 8) {
            throw new BusinessException(400, "选择题最多支持 8 个选项");
        }

        Set<String> keys = new LinkedHashSet<>();
        List<QuestionOption> normalized = new ArrayList<>();
        for (QuestionOption option : options) {
            if (option == null) {
                throw new BusinessException(400, "选项不能为空");
            }
            String key = option.key() == null ? "" : option.key().trim().toUpperCase(Locale.ROOT);
            String text = option.text() == null ? "" : option.text().trim();
            if (!key.matches("[A-H]")) {
                throw new BusinessException(400, "选项标识只能是 A-H");
            }
            if (text.isEmpty()) {
                throw new BusinessException(400, "选项内容不能为空");
            }
            if (!keys.add(key)) {
                throw new BusinessException(400, "选项标识不能重复");
            }
            normalized.add(new QuestionOption(key, text));
        }
        normalized.sort(Comparator.comparing(QuestionOption::key));
        return normalized;
    }

    public static String normalizeSingle(String answer, Set<String> optionKeys) {
        String value = answer == null ? "" : answer.trim().toUpperCase(Locale.ROOT);
        if (!optionKeys.contains(value)) {
            throw new BusinessException(400, "单选题答案必须是选项之一");
        }
        return value;
    }

    public static String normalizeMultiple(String answer, Set<String> optionKeys) {
        String value = answer == null ? "" : answer.trim().toUpperCase(Locale.ROOT);
        if (value.isEmpty()) {
            throw new BusinessException(400, "多选题答案不能为空");
        }

        Set<String> selected = new LinkedHashSet<>();
        for (String token : value.split("[,，\\s]+")) {
            if (token.isEmpty()) {
                continue;
            }
            if (token.length() > 1 && token.chars().allMatch(ch -> optionKeys.contains(String.valueOf((char) ch)))) {
                token.chars().forEach(ch -> selected.add(String.valueOf((char) ch)));
            } else {
                selected.add(token);
            }
        }
        if (selected.size() < 2) {
            throw new BusinessException(400, "多选题至少需要 2 个正确选项");
        }
        for (String key : selected) {
            if (!optionKeys.contains(key)) {
                throw new BusinessException(400, "多选题答案必须是选项之一");
            }
        }
        List<String> sorted = new ArrayList<>(selected);
        sorted.sort(String::compareTo);
        return String.join(",", sorted);
    }

    public static String normalizeJudge(String answer) {
        String value = answer == null ? "" : answer.trim().toUpperCase(Locale.ROOT);
        return switch (value) {
            case "T", "TRUE", "正确", "1" -> "T";
            case "F", "FALSE", "错误", "0" -> "F";
            default -> throw new BusinessException(400, "判断题答案只能是 T（正确）或 F（错误）");
        };
    }
}
