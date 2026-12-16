package com.easyexam.student.service;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.util.StringUtils;

import com.easyexam.common.BusinessException;
import com.easyexam.question.dto.QuestionOption;

/**
 * 学生答案的保存校验与阅卷口径。保存时校验选项，阅卷时只做集合/字符串比较，
 * 不信任客户端传入的分值或正确答案。
 */
public final class StudentAnswerGrader {

    private StudentAnswerGrader() {
    }

    public static String normalizeForSave(String type, String rawAnswer, List<QuestionOption> options) {
        String normalizedType = normalizeType(type);
        String value = rawAnswer == null ? "" : rawAnswer.trim();
        if (value.isEmpty()) {
            return "";
        }
        Set<String> optionKeys = optionKeys(options);
        return switch (normalizedType) {
            case "SINGLE" -> normalizeSingle(value, optionKeys);
            case "MULTIPLE" -> normalizeMultiple(value, optionKeys);
            case "JUDGE" -> normalizeJudge(value);
            default -> throw new BusinessException(400, "题目类型不支持");
        };
    }

    public static boolean isCorrect(String type, String studentAnswer, String correctAnswer) {
        if (!StringUtils.hasText(studentAnswer)) {
            return false;
        }
        String normalizedType = normalizeType(type);
        String student = canonical(normalizedType, studentAnswer);
        String correct = canonical(normalizedType, correctAnswer);
        return student != null && correct != null && student.equals(correct);
    }

    public static String normalizeType(String type) {
        return type == null ? "" : type.trim().toUpperCase(Locale.ROOT);
    }

    private static String canonical(String type, String answer) {
        if (answer == null || answer.trim().isEmpty()) {
            return null;
        }
        return switch (type) {
            case "SINGLE" -> {
                String value = answer.trim().toUpperCase(Locale.ROOT);
                yield value.matches("[A-H]") ? value : null;
            }
            case "MULTIPLE" -> {
                Set<String> keys = new TreeSet<>();
                for (String token : answer.trim().toUpperCase(Locale.ROOT).split("[,，\\s]+")) {
                    if (!token.isEmpty()) {
                        if (!token.matches("[A-H]+")) {
                            yield null;
                        }
                        for (int i = 0; i < token.length(); i++) {
                            keys.add(String.valueOf(token.charAt(i)));
                        }
                    }
                }
                yield keys.isEmpty() ? null : String.join(",", keys);
            }
            case "JUDGE" -> normalizeJudgeOrNull(answer);
            default -> null;
        };
    }

    private static String normalizeSingle(String value, Set<String> optionKeys) {
        String normalized = value.toUpperCase(Locale.ROOT);
        if (!normalized.matches("[A-H]") || (!optionKeys.isEmpty() && !optionKeys.contains(normalized))) {
            throw new BusinessException(400, "单选题答案必须是选项之一");
        }
        return normalized;
    }

    private static String normalizeMultiple(String value, Set<String> optionKeys) {
        Set<String> selected = new LinkedHashSet<>();
        for (String token : value.toUpperCase(Locale.ROOT).split("[,，\\s]+")) {
            if (token.isEmpty()) {
                continue;
            }
            if (!token.matches("[A-H]+")) {
                throw new BusinessException(400, "多选题答案必须是选项之一");
            }
            for (int i = 0; i < token.length(); i++) {
                String key = String.valueOf(token.charAt(i));
                if (!optionKeys.isEmpty() && !optionKeys.contains(key)) {
                    throw new BusinessException(400, "多选题答案必须是选项之一");
                }
                if (!selected.add(key)) {
                    throw new BusinessException(400, "多选题答案不能包含重复选项");
                }
            }
        }
        if (selected.isEmpty()) {
            return "";
        }
        List<String> sorted = new ArrayList<>(selected);
        sorted.sort(String::compareTo);
        return String.join(",", sorted);
    }

    private static String normalizeJudge(String value) {
        String normalized = normalizeJudgeOrNull(value);
        if (normalized == null) {
            throw new BusinessException(400, "判断题答案只能是 T（正确）或 F（错误）");
        }
        return normalized;
    }

    private static String normalizeJudgeOrNull(String value) {
        String normalized = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        return switch (normalized) {
            case "T", "TRUE", "正确", "1" -> "T";
            case "F", "FALSE", "错误", "0" -> "F";
            default -> null;
        };
    }

    private static Set<String> optionKeys(List<QuestionOption> options) {
        if (options == null || options.isEmpty()) {
            return Set.of();
        }
        Set<String> keys = new LinkedHashSet<>();
        for (QuestionOption option : options) {
            if (option != null && StringUtils.hasText(option.key())) {
                keys.add(option.key().trim().toUpperCase(Locale.ROOT));
            }
        }
        return keys;
    }
}
