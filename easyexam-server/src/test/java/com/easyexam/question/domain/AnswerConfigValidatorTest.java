package com.easyexam.question.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

import com.easyexam.common.BusinessException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

class AnswerConfigValidatorTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final AnswerConfigValidator validator = new AnswerConfigValidator(objectMapper);

    @Test
    void legacyObjectiveTypesOnlyAcceptNullConfig() throws Exception {
        for (QuestionType type : new QuestionType[]{
                QuestionType.SINGLE, QuestionType.MULTIPLE, QuestionType.JUDGE}) {
            assertThat(validator.validate(type, null)).isNull();
            assertThat(validator.validate(type, objectMapper.nullNode())).isNull();
            assertThatThrownBy(() -> validate(type, "{\"version\":1}"))
                    .isInstanceOf(BusinessException.class)
                    .hasMessageContaining("该题型不支持 answerConfig");
        }
    }

    @Test
    void fillAcceptsSingleAndMultipleBlanksWithNormalizedDefaults() throws Exception {
        ValidatedAnswerConfig single = validate(QuestionType.FILL, """
                {"version":1,"blanks":[{"no":1,"acceptAnswers":[" Vue 3 ","vue 3"]}]}
                """);
        JsonNode singleConfig = single.config();
        assertThat(singleConfig.get("scoring").asText()).isEqualTo("ALL_OR_NOTHING");
        assertThat(singleConfig.get("whitespaceMode").asText()).isEqualTo("TRIM_COLLAPSE");
        assertThat(singleConfig.get("blanks").get(0).get("ignoreCase").asBoolean()).isTrue();
        assertThat(singleConfig.get("blanks").get(0).get("acceptAnswers").get(0).asText()).isEqualTo("Vue 3");
        assertThat(single.answerSummary()).isEqualTo("1:Vue 3|vue 3");

        ValidatedAnswerConfig multi = validate(QuestionType.FILL, """
                {
                  "version": 1,
                  "blanks": [
                    {"no":1,"acceptAnswers":["reactive","响应式对象"],"ignoreCase":true},
                    {"no":2,"acceptAnswers":["setup"],"ignoreCase":false}
                  ],
                  "scoring": "PER_BLANK",
                  "whitespaceMode": "EXACT"
                }
                """);
        assertThat(multi.config().get("blanks")).hasSize(2);
        assertThat(multi.config().get("blanks").get(1).get("ignoreCase").asBoolean()).isFalse();
        assertThat(multi.config().get("scoring").asText()).isEqualTo("PER_BLANK");
        assertThat(multi.config().get("whitespaceMode").asText()).isEqualTo("EXACT");
        assertThat(multi.answerSummary()).isEqualTo("1:reactive|响应式对象; 2:setup");
    }

    @Test
    void fillSummaryIsTruncatedTo255Characters() throws Exception {
        StringBuilder answers = new StringBuilder();
        for (int i = 0; i < 10; i++) {
            if (i > 0) {
                answers.append(',');
            }
            answers.append('"').append("答".repeat(30)).append(i).append('"');
        }
        ValidatedAnswerConfig result = validate(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[" + answers + "]}]}");
        assertThat(result.answerSummary()).hasSize(255);
    }

    @Test
    void fillRejectsMissingFieldsWrongTypesAndBoundaryViolations() throws Exception {
        expectError(QuestionType.FILL, "{\"version\":1,\"blanks\":[]}", "填空题至少需要 1 个空");
        expectError(QuestionType.FILL, fillWithBlankCount(11), "填空题最多支持 10 个空");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":2,\"acceptAnswers\":[\"a\"]}]}", "空位编号");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":\"1\",\"acceptAnswers\":[\"a\"]}]}", "必须是整数");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[]}]}", "可接受答案不能为空");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[\"  \"]}]}", "可接受答案不能为空");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[\"" + "a".repeat(101) + "\"]}]}",
                "不能超过 100 个字符");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[\"a\",\"a\"]}]}", "不能重复");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[\"a\"],\"ignoreCase\":\"yes\"}]}",
                "必须是布尔值");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[\"a\"]}],\"scoring\":\"PARTIAL\"}",
                "scoring 只能是 ALL_OR_NOTHING 或 PER_BLANK");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[\"a\"]}],\"whitespaceMode\":\"LOWERCASE\"}",
                "whitespaceMode 只能是 TRIM_COLLAPSE、TRIM 或 EXACT");
        expectError(QuestionType.FILL,
                "{\"version\":1,\"blanks\":[{\"no\":1,\"acceptAnswers\":[\"a\"],\"gradingMode\":\"MANUAL\"}]}",
                "不允许的字段：gradingMode");
    }

    @Test
    void shortValidatesReferenceRubricAndWordLimits() throws Exception {
        ValidatedAnswerConfig valid = validate(QuestionType.SHORT, """
                {"version":1,"referenceAnswer":"  参考答案  ","rubric":"评分细则","minWords":10,"maxWords":100}
                """);
        assertThat(valid.config().get("referenceAnswer").asText()).isEqualTo("参考答案");
        assertThat(valid.config().get("minWords").asInt()).isEqualTo(10);
        assertThat(valid.config().get("maxWords").asInt()).isEqualTo(100);
        assertThat(valid.answerSummary()).isEqualTo("参考答案");

        ValidatedAnswerConfig rubricOnly = validate(QuestionType.SHORT,
                "{\"version\":1,\"rubric\":\"评分细则\"}");
        assertThat(rubricOnly.config().get("minWords").asInt()).isZero();
        assertThat(rubricOnly.config().get("maxWords").asInt()).isZero();
        assertThat(rubricOnly.answerSummary()).isEqualTo("简答题，按评分要点人工阅卷");

        ValidatedAnswerConfig unlimitedMax = validate(QuestionType.SHORT,
                "{\"version\":1,\"referenceAnswer\":\"要点\",\"minWords\":100,\"maxWords\":0}");
        assertThat(unlimitedMax.config().get("maxWords").asInt()).isZero();

        expectError(QuestionType.SHORT, "{\"version\":1,\"referenceAnswer\":\" \",\"rubric\":\"\"}",
                "简答题参考答案与评分细则不能同时为空");
        expectError(QuestionType.SHORT,
                "{\"version\":1,\"referenceAnswer\":\"a\",\"minWords\":100,\"maxWords\":50}",
                "maxWords 不能小于 minWords");
        expectError(QuestionType.SHORT,
                "{\"version\":1,\"referenceAnswer\":\"a\",\"minWords\":-1}", "minWords 必须在 0-5000 之间");
        expectError(QuestionType.SHORT,
                "{\"version\":1,\"referenceAnswer\":\"a\",\"maxWords\":5001}", "maxWords 必须在 0-5000 之间");
        expectError(QuestionType.SHORT,
                "{\"version\":1,\"referenceAnswer\":\"a\",\"minWords\":1.5}", "必须是整数");
        expectError(QuestionType.SHORT,
                "{\"version\":1,\"referenceAnswer\":\"" + "x".repeat(5001) + "\"}", "不能超过 5000 个字符");
        expectError(QuestionType.SHORT,
                "{\"version\":1,\"rubric\":\"" + "x".repeat(2001) + "\"}", "不能超过 2000 个字符");
        expectError(QuestionType.SHORT,
                "{\"version\":1,\"referenceAnswer\":\"a\",\"scoreOverride\":100}", "不允许的字段：scoreOverride");
    }

    @Test
    void mediaValidatesKindsCountFileSizeAndTextRules() throws Exception {
        ValidatedAnswerConfig valid = validate(QuestionType.MEDIA, """
                {
                  "version": 1,
                  "instruction": " 请上传演示材料 ",
                  "allowedKinds": ["image", "VIDEO"],
                  "maxCount": 2,
                  "maxFileSizeMb": 5,
                  "textRequired": true,
                  "maxTextLength": 500,
                  "referenceAnswer": "参考要点",
                  "rubric": "评分要点"
                }
                """);
        JsonNode config = valid.config();
        assertThat(config.get("instruction").asText()).isEqualTo("请上传演示材料");
        assertThat(config.get("allowedKinds").get(0).asText()).isEqualTo("IMAGE");
        assertThat(config.get("allowedKinds").get(1).asText()).isEqualTo("VIDEO");
        assertThat(config.get("textRequired").asBoolean()).isTrue();
        assertThat(config.get("maxTextLength").asInt()).isEqualTo(500);
        assertThat(valid.answerSummary()).isEqualTo("多媒体作答，按评分要点人工阅卷");

        ValidatedAnswerConfig defaults = validate(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"DOC\"],\"maxCount\":1,\"maxFileSizeMb\":10}");
        assertThat(defaults.config().get("textRequired").asBoolean()).isFalse();
        assertThat(defaults.config().get("maxTextLength").asInt()).isEqualTo(1000);

        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"allowedKinds\":[\"IMAGE\"],\"maxCount\":1,\"maxFileSizeMb\":5}",
                "多媒体题说明不能为空");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[],\"maxCount\":1,\"maxFileSizeMb\":5}",
                "多媒体题至少允许一种附件类型");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"EXE\"],\"maxCount\":1,\"maxFileSizeMb\":5}",
                "不支持的附件类型：EXE");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\",\"image\"],\"maxCount\":1,\"maxFileSizeMb\":5}",
                "附件类型不能重复");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":0,\"maxFileSizeMb\":5}",
                "附件数量只能为 1-3");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":4,\"maxFileSizeMb\":5}",
                "附件数量只能为 1-3");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":1,\"maxFileSizeMb\":0}",
                "单文件大小限制必须在 1-20 MB 之间");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":1,\"maxFileSizeMb\":6}",
                "全局上限 5 MB");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"VIDEO\"],\"maxCount\":1,\"maxFileSizeMb\":21}",
                "单文件大小限制必须在 1-20 MB 之间");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":1,\"maxFileSizeMb\":5,\"textRequired\":\"yes\"}",
                "必须是布尔值");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":1,\"maxFileSizeMb\":5,\"maxTextLength\":1001}",
                "文字说明最大长度必须在 1-1000 之间");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":1,\"maxFileSizeMb\":5,\"rubric\":\"" + "x".repeat(2001) + "\"}",
                "不能超过 2000 个字符");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"说明\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":1,\"maxFileSizeMb\":5,\"gradingMode\":\"AUTO\"}",
                "不允许的字段：gradingMode");
    }

    @Test
    void codeValidatesLanguagesTemplateExamplesAndRubric() throws Exception {
        ValidatedAnswerConfig valid = validate(QuestionType.CODE, """
                {
                  "version": 1,
                  "languages": ["java", "PYTHON", "C", "CPP", "JAVASCRIPT"],
                  "starterCode": "function solve() {\\n  return 0;\\n}",
                  "ioExamples": [
                    {"input": "1 2", "output": "3", "explanation": "求和"},
                    {"input": "", "output": "0"}
                  ],
                  "referenceAnswer": "参考实现",
                  "rubric": "评分说明"
                }
                """);
        JsonNode config = valid.config();
        assertThat(config.get("languages")).hasSize(5);
        assertThat(config.get("languages").get(0).asText()).isEqualTo("JAVA");
        assertThat(config.get("languages").get(4).asText()).isEqualTo("JAVASCRIPT");
        assertThat(config.get("starterCode").asText()).contains("\n  return 0;\n");
        assertThat(config.get("ioExamples")).hasSize(2);
        assertThat(config.get("ioExamples").get(1).get("explanation").asText()).isEmpty();
        assertThat(valid.answerSummary()).isEqualTo("代码人工阅卷，无唯一答案");

        ValidatedAnswerConfig minimal = validate(QuestionType.CODE,
                "{\"version\":1,\"languages\":[\"PYTHON\"],\"rubric\":\"评分说明\"}");
        assertThat(minimal.config().get("starterCode").asText()).isEmpty();
        assertThat(minimal.config().get("ioExamples")).isEmpty();

        expectError(QuestionType.CODE, "{\"version\":1,\"languages\":[],\"rubric\":\"说明\"}",
                "编程题至少允许一种编程语言");
        expectError(QuestionType.CODE, "{\"version\":1,\"languages\":[\"GO\"],\"rubric\":\"说明\"}",
                "不支持的编程语言：GO");
        expectError(QuestionType.CODE, "{\"version\":1,\"languages\":[\"JAVA\",\"java\"],\"rubric\":\"说明\"}",
                "编程语言不能重复");
        expectError(QuestionType.CODE,
                "{\"version\":1,\"languages\":[\"JAVA\"],\"starterCode\":\"" + "x".repeat(2001) + "\",\"rubric\":\"说明\"}",
                "不能超过 2000 个字符");
        expectError(QuestionType.CODE,
                "{\"version\":1,\"languages\":[\"JAVA\"],\"ioExamples\":{},\"rubric\":\"说明\"}",
                "ioExamples 必须是数组");
        expectError(QuestionType.CODE,
                "{\"version\":1,\"languages\":[\"JAVA\"],\"ioExamples\":[{\"output\":\"1\"},{\"output\":\"2\"},{\"output\":\"3\"},{\"output\":\"4\"},{\"output\":\"5\"},{\"output\":\"6\"}],\"rubric\":\"说明\"}",
                "输入输出示例最多 5 个");
        expectError(QuestionType.CODE,
                "{\"version\":1,\"languages\":[\"JAVA\"],\"ioExamples\":[{\"input\":\"1\"}],\"rubric\":\"说明\"}",
                "output 不能为空");
        expectError(QuestionType.CODE,
                "{\"version\":1,\"languages\":[\"JAVA\"],\"ioExamples\":[{\"input\":\"1\",\"output\":\"2\",\"hidden\":true}],\"rubric\":\"说明\"}",
                "不允许的字段：hidden");
        expectError(QuestionType.CODE, "{\"version\":1,\"languages\":[\"JAVA\"],\"rubric\":\" \"}",
                "编程题评分说明不能为空");
        expectError(QuestionType.CODE, "{\"version\":1,\"languages\":[\"JAVA\"],\"rubric\":\"说明\",\"scoreOverride\":10}",
                "不允许的字段：scoreOverride");
        expectError(QuestionType.CODE,
                "{\"version\":1,\"languages\":[\"JAVA\"],\"rubric\":\"说明\",\"referenceAnswer\":\"" + "x".repeat(5001) + "\"}",
                "不能超过 5000 个字符");
    }

    @Test
    void envelopeRequiresVersionedObjectAndRejectsDangerousClientFields() throws Exception {
        expectError(QuestionType.FILL, null, "填空题必须提供 answerConfig");
        expectError(QuestionType.SHORT, "[]", "answerConfig 必须是 JSON 对象");
        expectError(QuestionType.SHORT, "{\"referenceAnswer\":\"a\"}", "answerConfig.version 不能为空");
        expectError(QuestionType.SHORT, "{\"version\":\"1\",\"referenceAnswer\":\"a\"}", "answerConfig.version 必须是整数");
        expectError(QuestionType.SHORT, "{\"version\":1.5,\"referenceAnswer\":\"a\"}", "answerConfig.version 必须是整数");
        expectError(QuestionType.SHORT, "{\"version\":2,\"referenceAnswer\":\"a\"}", "不支持的 answerConfig 版本：2");
        expectError(QuestionType.SHORT, "{\"version\":1,\"referenceAnswer\":\"a\",\"gradingMode\":\"MANUAL\"}",
                "不允许的字段：gradingMode");
        expectError(QuestionType.MEDIA,
                "{\"version\":1,\"instruction\":\"x\",\"allowedKinds\":[\"IMAGE\"],\"maxCount\":1,\"maxFileSizeMb\":5,\"scoreOverride\":100}",
                "不允许的字段：scoreOverride");
        expectError(QuestionType.CODE,
                "{\"version\":1,\"languages\":[\"JAVA\"],\"rubric\":\"说明\",\"executeCode\":true}",
                "不允许的字段：executeCode");
    }

    private ValidatedAnswerConfig validate(QuestionType type, String json) throws Exception {
        JsonNode node = json == null ? null : objectMapper.readTree(json);
        return validator.validate(type, node);
    }

    private void expectError(QuestionType type, String json, String expectedMessage) {
        assertThatThrownBy(() -> validate(type, json))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(expectedMessage);
    }

    private String fillWithBlankCount(int count) {
        StringBuilder builder = new StringBuilder("{\"version\":1,\"blanks\":[");
        for (int index = 0; index < count; index++) {
            if (index > 0) {
                builder.append(',');
            }
            builder.append("{\"no\":").append(index + 1).append(",\"acceptAnswers\":[\"a\"]}");
        }
        return builder.append("]}").toString();
    }
}