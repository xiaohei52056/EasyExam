package com.easyexam.question.domain;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.easyexam.common.BusinessException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * V1.1 题型 answerConfig 服务端严格校验器。
 *
 * <p>规则：</p>
 * <ul>
 *   <li>所有新题型配置必须为 JSON 对象，带 version=1；</li>
 *   <li>按题型白名单拒绝未知字段（包括 gradingMode、scoreOverride 等危险字段）；</li>
 *   <li>严格校验字段类型、必填项、取值范围与跨字段约束，校验失败统一返回 400 与明确中文提示；</li>
 *   <li>归一化后输出规范 JSON 对象，并由服务端生成兼容旧 answer 列的摘要。</li>
 * </ul>
 */
@Component
public class AnswerConfigValidator {

    public static final int SUPPORTED_VERSION = 1;

    private static final Set<String> FILL_FIELDS = Set.of("version", "blanks", "scoring", "whitespaceMode");
    private static final Set<String> FILL_BLANK_FIELDS = Set.of("no", "acceptAnswers", "ignoreCase");
    private static final Set<String> SHORT_FIELDS = Set.of("version", "referenceAnswer", "rubric", "minWords", "maxWords");
    private static final Set<String> MEDIA_FIELDS = Set.of("version", "instruction", "allowedKinds", "maxCount",
            "maxFileSizeMb", "textRequired", "maxTextLength", "referenceAnswer", "rubric");
    private static final Set<String> CODE_FIELDS = Set.of("version", "languages", "starterCode", "ioExamples",
            "referenceAnswer", "rubric");
    private static final Set<String> IO_EXAMPLE_FIELDS = Set.of("input", "output", "explanation");

    private final ObjectMapper objectMapper;

    public AnswerConfigValidator(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public ValidatedAnswerConfig validate(QuestionType type, JsonNode rawConfig) {
        if (type == null) {
            throw new BusinessException(400, "不支持的题型");
        }
        if (type.isLegacyObjective()) {
            if (rawConfig != null && !rawConfig.isNull()) {
                throw new BusinessException(400, "该题型不支持 answerConfig");
            }
            return null;
        }
        if (rawConfig == null || rawConfig.isNull()) {
            throw new BusinessException(400, type.getLabel() + "必须提供 answerConfig");
        }
        if (!rawConfig.isObject()) {
            throw new BusinessException(400, "answerConfig 必须是 JSON 对象");
        }
        return switch (type) {
            case FILL -> validateFill(rawConfig);
            case SHORT -> validateShort(rawConfig);
            case MEDIA -> validateMedia(rawConfig);
            case CODE -> validateCode(rawConfig);
            default -> throw new BusinessException(400, "不支持的题型");
        };
    }

    private ValidatedAnswerConfig validateFill(JsonNode node) {
        rejectUnknownFields(node, FILL_FIELDS, "answerConfig");
        int version = requireVersion(node);

        JsonNode blanksNode = requireArray(node, "blanks", "answerConfig", true);
        if (blanksNode.size() == 0) {
            throw new BusinessException(400, "填空题至少需要 1 个空");
        }
        if (blanksNode.size() > 10) {
            throw new BusinessException(400, "填空题最多支持 10 个空");
        }

        List<FillAnswerConfig.Blank> blanks = new ArrayList<>();
        for (int index = 0; index < blanksNode.size(); index++) {
            int expectedNo = index + 1;
            String path = "answerConfig.blanks[" + index + "]";
            JsonNode blankNode = blanksNode.get(index);
            if (blankNode == null || !blankNode.isObject()) {
                throw new BusinessException(400, "第 " + expectedNo + " 空配置必须是 JSON 对象");
            }
            rejectUnknownFields(blankNode, FILL_BLANK_FIELDS, path);

            JsonNode noNode = blankNode.get("no");
            if (noNode == null || noNode.isNull()) {
                throw new BusinessException(400, "第 " + expectedNo + " 空的 no 不能为空");
            }
            int no = readInt(noNode, path + ".no");
            if (no != expectedNo) {
                throw new BusinessException(400, "第 " + expectedNo + " 空的编号必须为 " + expectedNo
                        + "（空位编号从 1 开始连续递增）");
            }

            JsonNode answersNode = requireArray(blankNode, "acceptAnswers", path, true);
            if (answersNode.size() == 0) {
                throw new BusinessException(400, "第 " + expectedNo + " 空的可接受答案不能为空");
            }
            if (answersNode.size() > 10) {
                throw new BusinessException(400, "第 " + expectedNo + " 空的可接受答案最多 10 个");
            }
            List<String> acceptAnswers = new ArrayList<>();
            Set<String> seenAnswers = new HashSet<>();
            for (int answerIndex = 0; answerIndex < answersNode.size(); answerIndex++) {
                JsonNode answerNode = answersNode.get(answerIndex);
                if (answerNode == null || !answerNode.isTextual()) {
                    throw new BusinessException(400, "第 " + expectedNo + " 空的可接受答案必须是字符串");
                }
                String answer = answerNode.asText().trim();
                if (answer.isEmpty()) {
                    throw new BusinessException(400, "第 " + expectedNo + " 空的可接受答案不能为空");
                }
                if (answer.length() > 100) {
                    throw new BusinessException(400, "第 " + expectedNo + " 空的可接受答案不能超过 100 个字符");
                }
                if (!seenAnswers.add(answer)) {
                    throw new BusinessException(400, "第 " + expectedNo + " 空的可接受答案不能重复");
                }
                acceptAnswers.add(answer);
            }
            boolean ignoreCase = optionalBoolean(blankNode, "ignoreCase", path, true);
            blanks.add(new FillAnswerConfig.Blank(expectedNo, acceptAnswers, ignoreCase));
        }

        FillAnswerConfig.Scoring scoring = FillAnswerConfig.Scoring.ALL_OR_NOTHING;
        if (hasNonNull(node, "scoring")) {
            JsonNode scoringNode = node.get("scoring");
            if (!scoringNode.isTextual()) {
                throw new BusinessException(400, "scoring 只能是 ALL_OR_NOTHING 或 PER_BLANK");
            }
            try {
                scoring = FillAnswerConfig.Scoring.valueOf(scoringNode.asText().trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException exception) {
                throw new BusinessException(400, "scoring 只能是 ALL_OR_NOTHING 或 PER_BLANK");
            }
        }

        FillAnswerConfig.WhitespaceMode whitespaceMode = FillAnswerConfig.WhitespaceMode.TRIM_COLLAPSE;
        if (hasNonNull(node, "whitespaceMode")) {
            JsonNode whitespaceNode = node.get("whitespaceMode");
            if (!whitespaceNode.isTextual()) {
                throw new BusinessException(400, "whitespaceMode 只能是 TRIM_COLLAPSE、TRIM 或 EXACT");
            }
            try {
                whitespaceMode = FillAnswerConfig.WhitespaceMode.valueOf(
                        whitespaceNode.asText().trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException exception) {
                throw new BusinessException(400, "whitespaceMode 只能是 TRIM_COLLAPSE、TRIM 或 EXACT");
            }
        }

        FillAnswerConfig config = new FillAnswerConfig(version, blanks, scoring, whitespaceMode);
        List<String> summaries = new ArrayList<>();
        for (FillAnswerConfig.Blank blank : blanks) {
            summaries.add(blank.no() + ":" + String.join("|", blank.acceptAnswers()));
        }
        return toValidated(config, truncateSummary(String.join("; ", summaries)));
    }

    private ValidatedAnswerConfig validateShort(JsonNode node) {
        rejectUnknownFields(node, SHORT_FIELDS, "answerConfig");
        int version = requireVersion(node);

        String referenceAnswer = requireText(node, "referenceAnswer", "answerConfig", 5000, false, null);
        String rubric = requireText(node, "rubric", "answerConfig", 2000, false, null);
        if (referenceAnswer.isEmpty() && rubric.isEmpty()) {
            throw new BusinessException(400, "简答题参考答案与评分细则不能同时为空");
        }
        int minWords = optionalInt(node, "minWords", "answerConfig", 0, 0, 5000, "minWords 必须在 0-5000 之间");
        int maxWords = optionalInt(node, "maxWords", "answerConfig", 0, 0, 5000, "maxWords 必须在 0-5000 之间");
        if (maxWords > 0 && minWords > maxWords) {
            throw new BusinessException(400, "maxWords 不能小于 minWords");
        }

        ShortAnswerConfig config = new ShortAnswerConfig(version, referenceAnswer, rubric, minWords, maxWords);
        String summary = referenceAnswer.isEmpty()
                ? "简答题，按评分要点人工阅卷"
                : truncateSummary(referenceAnswer);
        return toValidated(config, summary);
    }

    private ValidatedAnswerConfig validateMedia(JsonNode node) {
        rejectUnknownFields(node, MEDIA_FIELDS, "answerConfig");
        int version = requireVersion(node);

        String instruction = requireText(node, "instruction", "answerConfig", 1000, true, "多媒体题说明不能为空");

        JsonNode kindsNode = requireArray(node, "allowedKinds", "answerConfig", true);
        if (kindsNode.size() == 0) {
            throw new BusinessException(400, "多媒体题至少允许一种附件类型");
        }
        if (kindsNode.size() > MediaAnswerConfig.MediaKind.values().length) {
            throw new BusinessException(400, "多媒体题允许的附件类型存在重复或不支持的值");
        }
        Set<MediaAnswerConfig.MediaKind> kinds = new LinkedHashSet<>();
        for (int index = 0; index < kindsNode.size(); index++) {
            JsonNode kindNode = kindsNode.get(index);
            if (kindNode == null || !kindNode.isTextual()) {
                throw new BusinessException(400, "多媒体题附件类型必须是字符串");
            }
            String rawKind = kindNode.asText().trim().toUpperCase(Locale.ROOT);
            MediaAnswerConfig.MediaKind kind;
            try {
                kind = MediaAnswerConfig.MediaKind.valueOf(rawKind);
            } catch (IllegalArgumentException exception) {
                throw new BusinessException(400, "不支持的附件类型：" + rawKind);
            }
            if (!kinds.add(kind)) {
                throw new BusinessException(400, "多媒体题允许的附件类型不能重复");
            }
        }

        int maxCount = requireInt(node, "maxCount", "answerConfig", 1, 3, "多媒体题附件数量只能为 1-3");
        int maxFileSizeMb = requireInt(node, "maxFileSizeMb", "answerConfig", 1, 20,
                "多媒体题单文件大小限制必须在 1-20 MB 之间");
        int globalLimit = kinds.stream().mapToInt(MediaAnswerConfig.MediaKind::getGlobalMaxFileSizeMb)
                .min().orElse(20);
        if (maxFileSizeMb > globalLimit) {
            throw new BusinessException(400, "单文件大小限制不能超过允许附件类型的全局上限 " + globalLimit + " MB");
        }
        boolean textRequired = optionalBoolean(node, "textRequired", "answerConfig", false);
        int maxTextLength = optionalInt(node, "maxTextLength", "answerConfig", 1000, 1, 1000,
                "文字说明最大长度必须在 1-1000 之间");
        String referenceAnswer = requireText(node, "referenceAnswer", "answerConfig", 2000, false, null);
        String rubric = requireText(node, "rubric", "answerConfig", 2000, false, null);

        MediaAnswerConfig config = new MediaAnswerConfig(version, instruction, new ArrayList<>(kinds),
                maxCount, maxFileSizeMb, textRequired, maxTextLength, referenceAnswer, rubric);
        return toValidated(config, "多媒体作答，按评分要点人工阅卷");
    }

    private ValidatedAnswerConfig validateCode(JsonNode node) {
        rejectUnknownFields(node, CODE_FIELDS, "answerConfig");
        int version = requireVersion(node);

        JsonNode languagesNode = requireArray(node, "languages", "answerConfig", true);
        if (languagesNode.size() == 0) {
            throw new BusinessException(400, "编程题至少允许一种编程语言");
        }
        if (languagesNode.size() > CodeAnswerConfig.CodeLanguage.values().length) {
            throw new BusinessException(400, "编程题允许的语言存在重复或不支持的值");
        }
        Set<CodeAnswerConfig.CodeLanguage> languages = new LinkedHashSet<>();
        for (int index = 0; index < languagesNode.size(); index++) {
            JsonNode languageNode = languagesNode.get(index);
            if (languageNode == null || !languageNode.isTextual()) {
                throw new BusinessException(400, "编程语言必须是字符串");
            }
            String rawLanguage = languageNode.asText().trim().toUpperCase(Locale.ROOT);
            CodeAnswerConfig.CodeLanguage language;
            try {
                language = CodeAnswerConfig.CodeLanguage.valueOf(rawLanguage);
            } catch (IllegalArgumentException exception) {
                throw new BusinessException(400, "不支持的编程语言：" + rawLanguage);
            }
            if (!languages.add(language)) {
                throw new BusinessException(400, "编程语言不能重复");
            }
        }

        String starterCode = optionalRawText(node, "starterCode", "answerConfig", 2000);
        List<CodeAnswerConfig.IoExample> examples = new ArrayList<>();
        if (hasNonNull(node, "ioExamples")) {
            JsonNode examplesNode = node.get("ioExamples");
            if (!examplesNode.isArray()) {
                throw new BusinessException(400, "answerConfig.ioExamples 必须是数组");
            }
            if (examplesNode.size() > 5) {
                throw new BusinessException(400, "输入输出示例最多 5 个");
            }
            for (int index = 0; index < examplesNode.size(); index++) {
                String examplePath = "answerConfig.ioExamples[" + index + "]";
                JsonNode exampleNode = examplesNode.get(index);
                if (exampleNode == null || !exampleNode.isObject()) {
                    throw new BusinessException(400, examplePath + " 必须是 JSON 对象");
                }
                rejectUnknownFields(exampleNode, IO_EXAMPLE_FIELDS, examplePath);
                String input = requirePresentText(exampleNode, "input", examplePath, 1000);
                String output = requireText(exampleNode, "output", examplePath, 1000, true,
                        examplePath + ".output 不能为空");
                String explanation = requireText(exampleNode, "explanation", examplePath, 500, false, null);
                examples.add(new CodeAnswerConfig.IoExample(input, output, explanation));
            }
        }
        String referenceAnswer = requireText(node, "referenceAnswer", "answerConfig", 5000, false, null);
        String rubric = requireText(node, "rubric", "answerConfig", 2000, true, "编程题评分说明不能为空");

        CodeAnswerConfig config = new CodeAnswerConfig(version, new ArrayList<>(languages), starterCode,
                examples, referenceAnswer, rubric);
        return toValidated(config, "代码人工阅卷，无唯一答案");
    }

    private ValidatedAnswerConfig toValidated(Object config, String answerSummary) {
        JsonNode normalized = objectMapper.valueToTree(config);
        return new ValidatedAnswerConfig(normalized, answerSummary);
    }

    private int requireVersion(JsonNode node) {
        JsonNode versionNode = node.get("version");
        if (versionNode == null || versionNode.isNull()) {
            throw new BusinessException(400, "answerConfig.version 不能为空");
        }
        if (!versionNode.isIntegralNumber() || !versionNode.canConvertToInt()) {
            throw new BusinessException(400, "answerConfig.version 必须是整数");
        }
        int version = versionNode.intValue();
        if (version != SUPPORTED_VERSION) {
            throw new BusinessException(400, "不支持的 answerConfig 版本：" + version);
        }
        return version;
    }

    private void rejectUnknownFields(JsonNode node, Set<String> allowedFields, String path) {
        Iterator<String> fieldNames = node.fieldNames();
        while (fieldNames.hasNext()) {
            String field = fieldNames.next();
            if (!allowedFields.contains(field)) {
                throw new BusinessException(400, path + " 包含不允许的字段：" + field);
            }
        }
    }

    private JsonNode requireArray(JsonNode node, String field, String path, boolean required) {
        if (!hasNonNull(node, field)) {
            if (required) {
                throw new BusinessException(400, path + "." + field + " 不能为空");
            }
            return null;
        }
        JsonNode value = node.get(field);
        if (!value.isArray()) {
            throw new BusinessException(400, path + "." + field + " 必须是数组");
        }
        return value;
    }

    private String requireText(JsonNode node, String field, String path, int maxLength,
            boolean required, String emptyMessage) {
        if (!hasNonNull(node, field)) {
            if (required) {
                throw new BusinessException(400, emptyMessage == null ? path + "." + field + " 不能为空" : emptyMessage);
            }
            return "";
        }
        JsonNode valueNode = node.get(field);
        if (!valueNode.isTextual()) {
            throw new BusinessException(400, path + "." + field + " 必须是字符串");
        }
        String value = valueNode.asText().trim();
        if (required && value.isEmpty()) {
            throw new BusinessException(400, emptyMessage == null ? path + "." + field + " 不能为空" : emptyMessage);
        }
        if (value.length() > maxLength) {
            throw new BusinessException(400, path + "." + field + " 不能超过 " + maxLength + " 个字符");
        }
        return value;
    }

    private String requirePresentText(JsonNode node, String field, String path, int maxLength) {
        if (!hasNonNull(node, field)) {
            throw new BusinessException(400, path + "." + field + " 不能为空");
        }
        JsonNode valueNode = node.get(field);
        if (!valueNode.isTextual()) {
            throw new BusinessException(400, path + "." + field + " 必须是字符串");
        }
        String value = valueNode.asText().trim();
        if (value.length() > maxLength) {
            throw new BusinessException(400, path + "." + field + " 不能超过 " + maxLength + " 个字符");
        }
        return value;
    }

    private String optionalRawText(JsonNode node, String field, String path, int maxLength) {
        if (!hasNonNull(node, field)) {
            return "";
        }
        JsonNode valueNode = node.get(field);
        if (!valueNode.isTextual()) {
            throw new BusinessException(400, path + "." + field + " 必须是字符串");
        }
        String value = valueNode.asText();
        if (value.length() > maxLength) {
            throw new BusinessException(400, path + "." + field + " 不能超过 " + maxLength + " 个字符");
        }
        return value;
    }

    private int requireInt(JsonNode node, String field, String path, int min, int max, String rangeMessage) {
        if (!hasNonNull(node, field)) {
            throw new BusinessException(400, path + "." + field + " 不能为空");
        }
        int value = readInt(node.get(field), path + "." + field);
        if (value < min || value > max) {
            throw new BusinessException(400, rangeMessage);
        }
        return value;
    }

    private int optionalInt(JsonNode node, String field, String path, int defaultValue,
            int min, int max, String rangeMessage) {
        if (!hasNonNull(node, field)) {
            return defaultValue;
        }
        int value = readInt(node.get(field), path + "." + field);
        if (value < min || value > max) {
            throw new BusinessException(400, rangeMessage);
        }
        return value;
    }

    private int readInt(JsonNode valueNode, String path) {
        if (!valueNode.isIntegralNumber() || !valueNode.canConvertToInt()) {
            throw new BusinessException(400, path + " 必须是整数");
        }
        return valueNode.intValue();
    }

    private boolean optionalBoolean(JsonNode node, String field, String path, boolean defaultValue) {
        if (!hasNonNull(node, field)) {
            return defaultValue;
        }
        JsonNode valueNode = node.get(field);
        if (!valueNode.isBoolean()) {
            throw new BusinessException(400, path + "." + field + " 必须是布尔值");
        }
        return valueNode.booleanValue();
    }

    private boolean hasNonNull(JsonNode node, String field) {
        return node.has(field) && !node.get(field).isNull();
    }

    private String truncateSummary(String value) {
        return value.length() <= 255 ? value : value.substring(0, 255);
    }
}