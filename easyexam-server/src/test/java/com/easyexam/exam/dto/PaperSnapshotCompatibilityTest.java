package com.easyexam.exam.dto;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.easyexam.question.dto.QuestionOption;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

class PaperSnapshotCompatibilityTest {

    private final ObjectMapper plainMapper = new ObjectMapper();

    @Test
    void legacyNineArgumentConstructorLeavesNewFieldsNullAndDerivesGradingMode() {
        PaperSnapshotItem single = new PaperSnapshotItem(1L, "SINGLE", "单选题", List.of(
                new QuestionOption("A", "选项A"), new QuestionOption("B", "选项B")),
                "A", "解析", 2, new BigDecimal("5.00"), 1);
        assertThat(single.gradingMode()).isNull();
        assertThat(single.answerConfig()).isNull();
        assertThat(single.effectiveGradingMode()).isEqualTo("AUTO");
        assertThat(single.isManualGrading()).isFalse();

        PaperSnapshotItem shortAnswer = new PaperSnapshotItem(2L, "SHORT", "简答题", List.of(),
                "摘要", "解析", 3, new BigDecimal("8.00"), 2);
        assertThat(shortAnswer.gradingMode()).isNull();
        assertThat(shortAnswer.answerConfig()).isNull();
        assertThat(shortAnswer.effectiveGradingMode()).isEqualTo("MANUAL");
        assertThat(shortAnswer.isManualGrading()).isTrue();

        PaperSnapshotItem media = new PaperSnapshotItem(3L, "MEDIA", "多媒体题", List.of(),
                null, null, 3, BigDecimal.ONE, 3);
        PaperSnapshotItem code = new PaperSnapshotItem(4L, "CODE", "编程题", List.of(),
                null, null, 3, BigDecimal.ONE, 4);
        PaperSnapshotItem fill = new PaperSnapshotItem(5L, "FILL", "填空题", List.of(),
                null, null, 2, BigDecimal.ONE, 5);
        PaperSnapshotItem unknown = new PaperSnapshotItem(6L, "UNKNOWN", "未知题型", List.of(),
                null, null, 1, BigDecimal.ONE, 6);

        assertThat(media.effectiveGradingMode()).isEqualTo("MANUAL");
        assertThat(code.effectiveGradingMode()).isEqualTo("MANUAL");
        assertThat(fill.effectiveGradingMode()).isEqualTo("AUTO");
        assertThat(unknown.effectiveGradingMode()).isEqualTo("AUTO");
        assertThat(unknown.isManualGrading()).isFalse();
    }

    @Test
    void explicitValidGradingModeWinsAndInvalidValueFallsBackToType() {
        PaperSnapshotItem manual = new PaperSnapshotItem(1L, "FILL", "题干", List.of(),
                "1:a", null, 2, BigDecimal.ONE, 1, "manual", null);
        assertThat(manual.effectiveGradingMode()).isEqualTo("MANUAL");

        PaperSnapshotItem invalid = new PaperSnapshotItem(2L, "SHORT", "题干", List.of(),
                "摘要", null, 2, BigDecimal.ONE, 2, "HUMAN", null);
        assertThat(invalid.effectiveGradingMode()).isEqualTo("MANUAL");
    }

    @Test
    void historicalSnapshotWithoutNewFieldsParsesWithPlainObjectMapper() throws Exception {
        String historicalJson = """
                [
                  {
                    "questionId": 101,
                    "type": "SINGLE",
                    "content": "Vue 3 的响应式核心 API 是？",
                    "options": [{"key":"A","text":"ref / reactive"},{"key":"B","text":"DOM"}],
                    "answer": "A",
                    "analysis": "解析",
                    "difficulty": 2,
                    "score": 5.0,
                    "sortOrder": 1
                  },
                  {
                    "questionId": 102,
                    "type": "MULTIPLE",
                    "content": "以下哪些属于 Composition API？",
                    "options": [{"key":"A","text":"ref"},{"key":"B","text":"reactive"}],
                    "answer": "A,B",
                    "analysis": "",
                    "difficulty": 2,
                    "score": 8.0,
                    "sortOrder": 2
                  },
                  {
                    "questionId": 103,
                    "type": "JUDGE",
                    "content": "判断题",
                    "options": [],
                    "answer": "T",
                    "analysis": "",
                    "difficulty": 1,
                    "score": 3.0,
                    "sortOrder": 3
                  }
                ]
                """;
        List<PaperSnapshotItem> items = plainMapper.readValue(historicalJson,
                new TypeReference<List<PaperSnapshotItem>>() {
                });

        assertThat(items).hasSize(3);
        assertThat(items.get(0).gradingMode()).isNull();
        assertThat(items.get(0).answerConfig()).isNull();
        assertThat(items.get(0).effectiveGradingMode()).isEqualTo("AUTO");
        assertThat(items.get(0).isManualGrading()).isFalse();
        assertThat(items.get(1).score()).isEqualByComparingTo("8.0");
        assertThat(items.get(2).type()).isEqualTo("JUDGE");
        assertThat(items).allMatch(item -> !item.isManualGrading());
    }

    @Test
    void newSnapshotRoundTripsWithPlainObjectMapperAndNeverSerializesHelperProperty() throws Exception {
        JsonNode config = plainMapper.readTree("""
                {"version":1,"referenceAnswer":"参考答案","rubric":"评分细则","minWords":10,"maxWords":100}
                """);
        PaperSnapshotItem manualItem = new PaperSnapshotItem(201L, "SHORT", "简答题", List.of(),
                "参考答案", "解析", 3, new BigDecimal("8.00"), 1, "MANUAL", config);
        PaperSnapshotItem autoItem = new PaperSnapshotItem(202L, "SINGLE", "单选题",
                List.of(new QuestionOption("A", "a"), new QuestionOption("B", "b")),
                "A", "解析", 2, new BigDecimal("5.00"), 2,
                "AUTO", null);

        String serialized = plainMapper.writeValueAsString(List.of(manualItem, autoItem));
        assertThat(serialized).contains("\"gradingMode\":\"MANUAL\"", "\"gradingMode\":\"AUTO\"",
                "\"answerConfig\":{\"version\":1", "\"questionId\":201");
        assertThat(serialized).doesNotContain("manualGrading");

        List<PaperSnapshotItem> restored = plainMapper.readValue(serialized,
                new TypeReference<List<PaperSnapshotItem>>() {
                });
        assertThat(restored).hasSize(2);
        assertThat(restored.get(0).gradingMode()).isEqualTo("MANUAL");
        assertThat(restored.get(0).isManualGrading()).isTrue();
        assertThat(restored.get(0).answerConfig().get("version").asInt()).isEqualTo(1);
        assertThat(restored.get(0).answerConfig().get("rubric").asText()).isEqualTo("评分细则");
        assertThat(restored.get(1).gradingMode()).isEqualTo("AUTO");
        assertThat(restored.get(1).answerConfig() == null || restored.get(1).answerConfig().isNull()).isTrue();
        assertThat(restored.get(1).isManualGrading()).isFalse();
        assertThat(restored.get(1).options()).hasSize(2);
    }
}