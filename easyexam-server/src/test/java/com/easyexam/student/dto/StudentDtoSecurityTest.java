package com.easyexam.student.dto;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.easyexam.question.dto.QuestionOption;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

class StudentDtoSecurityTest {

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Test
    void paperResponseNeverExposesCorrectAnswerOrAnalysis() {
        StudentPaperQuestion question = new StudentPaperQuestion(
                6L,
                "SINGLE",
                "Vue 3 的响应式核心 API 是？",
                List.of(new QuestionOption("A", "ref"), new QuestionOption("B", "reactive")),
                new BigDecimal("12.00"),
                1,
                "B",
                true
        );
        StudentExamPaper paper = new StudentExamPaper(
                10L, 2L, "Day 2 考试", "Day 1 试卷",
                LocalDateTime.of(2026, 12, 11, 18, 10),
                LocalDateTime.of(2026, 12, 11, 19, 10),
                LocalDateTime.of(2026, 12, 11, 18, 20),
                3000L, 1, 1, 0, new BigDecimal("12.00"),
                "IN_PROGRESS", List.of(question)
        );

        JsonNode node = objectMapper.valueToTree(paper);
        JsonNode questionNode = node.get("questions").get(0);
        assertFalse(questionNode.has("answer"));
        assertFalse(questionNode.has("correctAnswer"));
        assertFalse(questionNode.has("analysis"));
        assertFalse(questionNode.has("paperSnapshot"));
        assertTrue(questionNode.has("selectedAnswer"));
        assertFalse(node.has("paperSnapshot"));
        assertFalse(node.has("answer"));
    }

    @Test
    void resultResponseOnlyContainsScoreSummary() {
        StudentResult result = new StudentResult(
                10L, 2L, "Day 2 考试", "SUBMITTED",
                LocalDateTime.of(2026, 12, 11, 18, 10),
                LocalDateTime.of(2026, 12, 11, 19, 10),
                LocalDateTime.of(2026, 12, 11, 18, 40),
                new BigDecimal("45.00"), new BigDecimal("45.00"),
                4, 0, 0, 4
        );
        JsonNode node = objectMapper.valueToTree(result);
        assertFalse(node.has("answer"));
        assertFalse(node.has("correctAnswer"));
        assertFalse(node.has("analysis"));
        assertFalse(node.has("questions"));
        assertTrue(node.has("totalScore"));
        assertTrue(node.has("correctCount"));
    }

    @Test
    void reviewResponseContainsAnswersOnlyInFinishedReviewDto() {
        StudentReviewQuestion question = new StudentReviewQuestion(
                1L, 1, "SINGLE", "题干", List.of(new QuestionOption("A", "选项 A")),
                "A", "B", false, BigDecimal.ZERO, new BigDecimal("20.00"),
                "快照解析", "WRONG");
        StudentReviewDetail detail = new StudentReviewDetail(
                26L, 25L, "考试", "李同学", new BigDecimal("100.00"), new BigDecimal("80.00"),
                4, 1, 0, 5, LocalDateTime.of(2026, 12, 12, 15, 53, 17),
                "COMPLETED", List.of(question));

        JsonNode node = objectMapper.valueToTree(detail);
        JsonNode questionNode = node.get("questions").get(0);
        assertEquals("COMPLETED", node.get("reviewStatus").asText());
        assertEquals("B", questionNode.get("correctAnswer").asText());
        assertEquals("A", questionNode.get("studentAnswer").asText());
        assertEquals("WRONG", questionNode.get("answerStatus").asText());
        assertTrue(questionNode.has("analysis"));
        assertTrue(questionNode.has("isCorrect"));
        assertTrue(questionNode.has("earnedScore"));
        assertFalse(node.has("paperSnapshot"));
        assertFalse(node.has("answerRecord"));
    }
}
