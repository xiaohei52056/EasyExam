package com.easyexam.student.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.easyexam.common.BusinessException;
import com.easyexam.question.domain.FillAnswerConfig;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * 填空题（FILL）自动判分。
 *
 * <p>判分只使用试卷快照中冻结的 {@link FillAnswerConfig}，不读取当前题库。
 * 文本规范化顺序：Unicode NFKC（全角字母/数字/标点转半角，依据 FillAnswerConfig.WhitespaceMode
 * 的既有注释）→ whitespaceMode（TRIM_COLLAPSE / TRIM / EXACT）→ 按该空 ignoreCase 转小写。
 * 每个空可配置多个可接受答案，命中任意一个即该空正确。</p>
 *
 * <p>计分：ALL_OR_NOTHING 全对得满分，否则 0；PER_BLANK 按
 * 题目分值 × 正确空数 ÷ 总空数 计算，HALF_UP 保留两位小数并封顶题目分值。</p>
 */
public final class FillAnswerGrader {

    private static final BigDecimal ZERO = new BigDecimal("0.00");

    private FillAnswerGrader() {
    }

    public record BlankGrade(
            int no,
            String studentValue,
            boolean correct,
            List<String> acceptedAnswers
    ) {
        public BlankGrade {
            acceptedAnswers = acceptedAnswers == null ? List.of() : List.copyOf(acceptedAnswers);
        }
    }

    public record GradeResult(
            boolean answered,
            boolean fullyCorrect,
            int correctBlanks,
            int totalBlanks,
            BigDecimal score,
            List<BlankGrade> blankResults
    ) {
        public GradeResult {
            blankResults = blankResults == null ? List.of() : List.copyOf(blankResults);
        }
    }

    public static GradeResult grade(FillAnswerConfig config, JsonNode answerJson, BigDecimal questionScore) {
        if (config == null || config.blanks() == null || config.blanks().isEmpty()) {
            throw new BusinessException(409, "填空题配置异常，无法自动判分");
        }
        FillAnswerConfig.Scoring scoring = config.scoring() == null
                ? FillAnswerConfig.Scoring.ALL_OR_NOTHING : config.scoring();
        FillAnswerConfig.WhitespaceMode whitespaceMode = config.whitespaceMode() == null
                ? FillAnswerConfig.WhitespaceMode.TRIM_COLLAPSE : config.whitespaceMode();
        BigDecimal fullScore = questionScore == null
                ? ZERO : questionScore.setScale(2, RoundingMode.HALF_UP);
        if (fullScore.signum() < 0) {
            throw new BusinessException(409, "填空题分值配置异常，无法自动判分");
        }

        Map<Integer, String> submitted = extractSubmittedValues(answerJson);
        boolean answered = false;
        int correctBlanks = 0;
        List<BlankGrade> blankResults = new ArrayList<>();

        for (FillAnswerConfig.Blank blank : config.blanks()) {
            if (blank == null || blank.no() <= 0 || blank.acceptAnswers() == null || blank.acceptAnswers().isEmpty()) {
                throw new BusinessException(409, "填空题配置异常，无法自动判分");
            }
            String studentValue = submitted.getOrDefault(blank.no(), "");
            if (!isBlankValue(studentValue)) {
                answered = true;
            }
            boolean correct = false;
            if (!isBlankValue(studentValue)) {
                String normalizedStudent = normalizeText(studentValue, whitespaceMode, blank.ignoreCase());
                for (String accepted : blank.acceptAnswers()) {
                    String normalizedAccepted = normalizeText(accepted, whitespaceMode, blank.ignoreCase());
                    if (!normalizedStudent.isEmpty() && normalizedStudent.equals(normalizedAccepted)) {
                        correct = true;
                        break;
                    }
                }
            }
            if (correct) {
                correctBlanks++;
            }
            blankResults.add(new BlankGrade(blank.no(), studentValue, correct, blank.acceptAnswers()));
        }

        int totalBlanks = config.blanks().size();
        boolean fullyCorrect = answered && correctBlanks == totalBlanks;
        BigDecimal score = calculateScore(scoring, fullScore, correctBlanks, totalBlanks, fullyCorrect);
        return new GradeResult(answered, fullyCorrect, correctBlanks, totalBlanks, score, blankResults);
    }

    /**
     * 判断一个空的学生输入是否为空作答。Unicode 空白（含全角空格 U+3000、NBSP）视为空白。
     */
    public static boolean isBlankValue(String raw) {
        return stripUnicodeWhitespace(Normalizer.normalize(raw == null ? "" : raw, Normalizer.Form.NFKC)).isEmpty();
    }

    public static String normalizeText(String raw, FillAnswerConfig.WhitespaceMode mode, boolean ignoreCase) {
        String text = Normalizer.normalize(raw == null ? "" : raw, Normalizer.Form.NFKC);
        FillAnswerConfig.WhitespaceMode effectiveMode = mode == null
                ? FillAnswerConfig.WhitespaceMode.TRIM_COLLAPSE : mode;
        String normalized = switch (effectiveMode) {
            case EXACT -> text;
            case TRIM -> stripUnicodeWhitespace(text);
            case TRIM_COLLAPSE -> collapseUnicodeWhitespace(stripUnicodeWhitespace(text));
        };
        return ignoreCase ? normalized.toLowerCase(Locale.ROOT) : normalized;
    }

    private static BigDecimal calculateScore(FillAnswerConfig.Scoring scoring, BigDecimal fullScore,
            int correctBlanks, int totalBlanks, boolean fullyCorrect) {
        if (scoring == FillAnswerConfig.Scoring.ALL_OR_NOTHING) {
            return fullyCorrect ? fullScore : ZERO;
        }
        if (correctBlanks <= 0 || totalBlanks <= 0) {
            return ZERO;
        }
        BigDecimal calculated = fullScore
                .multiply(BigDecimal.valueOf(correctBlanks))
                .divide(BigDecimal.valueOf(totalBlanks), 2, RoundingMode.HALF_UP);
        if (calculated.compareTo(fullScore) > 0) {
            calculated = fullScore;
        }
        return calculated.setScale(2, RoundingMode.HALF_UP);
    }

    private static Map<Integer, String> extractSubmittedValues(JsonNode answerJson) {
        Map<Integer, String> values = new HashMap<>();
        if (answerJson == null || !answerJson.isObject()) {
            return values;
        }
        JsonNode blanks = answerJson.get("blanks");
        if (blanks == null || !blanks.isArray()) {
            return values;
        }
        for (JsonNode node : blanks) {
            if (node == null || !node.isObject() || !node.hasNonNull("no") || !node.get("no").isInt()) {
                continue;
            }
            int no = node.get("no").asInt();
            JsonNode valueNode = node.get("value");
            String value = valueNode == null || valueNode.isNull() ? "" : (valueNode.isTextual() ? valueNode.asText() : "");
            values.put(no, value);
        }
        return values;
    }

    private static String stripUnicodeWhitespace(String text) {
        int start = 0;
        int end = text.length();
        while (start < end) {
            int cp = text.codePointAt(start);
            if (!isUnicodeWhitespace(cp)) {
                break;
            }
            start += Character.charCount(cp);
        }
        while (end > start) {
            int cp = text.codePointBefore(end);
            if (!isUnicodeWhitespace(cp)) {
                break;
            }
            end -= Character.charCount(cp);
        }
        return text.substring(start, end);
    }

    private static String collapseUnicodeWhitespace(String text) {
        if (text.isEmpty()) {
            return text;
        }
        StringBuilder builder = new StringBuilder(text.length());
        boolean previousWhitespace = false;
        int index = 0;
        while (index < text.length()) {
            int cp = text.codePointAt(index);
            index += Character.charCount(cp);
            if (isUnicodeWhitespace(cp)) {
                if (!previousWhitespace) {
                    builder.append(' ');
                    previousWhitespace = true;
                }
            } else {
                builder.appendCodePoint(cp);
                previousWhitespace = false;
            }
        }
        return builder.toString();
    }

    private static boolean isUnicodeWhitespace(int codePoint) {
        return Character.isWhitespace(codePoint) || Character.isSpaceChar(codePoint);
    }
}