package com.easyexam.student.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import com.easyexam.common.BusinessException;
import com.easyexam.question.domain.FillAnswerConfig;
import com.easyexam.question.domain.FillAnswerConfig.Blank;
import com.easyexam.question.domain.FillAnswerConfig.Scoring;
import com.easyexam.question.domain.FillAnswerConfig.WhitespaceMode;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

class FillAnswerGraderTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private FillAnswerConfig config(Scoring scoring, WhitespaceMode mode) {
        return new FillAnswerConfig(1, List.of(
                new Blank(1, List.of("Spring Boot", "SpringBoot"), true),
                new Blank(2, List.of("自动阅卷"), false)
        ), scoring, mode);
    }

    private JsonNode answers(String first, String second) {
        return objectMapper.valueToTree(java.util.Map.of("blanks", List.of(
                java.util.Map.of("no", 1, "value", first),
                java.util.Map.of("no", 2, "value", second))));
    }

    @Test
    void allCorrectGetsFullScoreForBothScoringModes() {
        for (Scoring scoring : Scoring.values()) {
            FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(
                    config(scoring, WhitespaceMode.TRIM_COLLAPSE), answers(" spring boot ", "自动阅卷"),
                    new BigDecimal("10"));
            assertTrue(result.answered());
            assertTrue(result.fullyCorrect());
            assertEquals(2, result.correctBlanks());
            assertEquals(new BigDecimal("10.00"), result.score());
        }
    }

    @Test
    void partialCorrectFollowsScoringMode() {
        FillAnswerGrader.GradeResult allOrNothing = FillAnswerGrader.grade(
                config(Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE),
                answers("spring boot", "机器学习"), new BigDecimal("10"));
        assertTrue(allOrNothing.answered());
        assertFalse(allOrNothing.fullyCorrect());
        assertEquals(1, allOrNothing.correctBlanks());
        assertEquals(new BigDecimal("0.00"), allOrNothing.score());

        FillAnswerGrader.GradeResult perBlank = FillAnswerGrader.grade(
                config(Scoring.PER_BLANK, WhitespaceMode.TRIM_COLLAPSE),
                answers("spring boot", "机器学习"), new BigDecimal("10"));
        assertTrue(perBlank.answered());
        assertFalse(perBlank.fullyCorrect());
        assertEquals(1, perBlank.correctBlanks());
        assertEquals(new BigDecimal("5.00"), perBlank.score());
    }

    @ParameterizedTest
    @EnumSource(WhitespaceMode.class)
    void whitespaceModesAndScoringCombinations(WhitespaceMode mode) {
        String spaced = "  Spring   Boot  ";
        FillAnswerConfig allOrNothing = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring Boot"), true)), Scoring.ALL_OR_NOTHING, mode);
        FillAnswerGrader.GradeResult correct = FillAnswerGrader.grade(
                allOrNothing, answers(spaced, ""), new BigDecimal("3"));
        if (mode == WhitespaceMode.TRIM_COLLAPSE) {
            assertTrue(correct.fullyCorrect());
            assertEquals(new BigDecimal("3.00"), correct.score());
        } else {
            // TRIM 不去掉中间连续空白，EXACT 连首尾空白也保留，均不能匹配规范答案。
            assertFalse(correct.fullyCorrect());
            assertEquals(new BigDecimal("0.00"), correct.score());
        }

        FillAnswerConfig trimCompatible = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring Boot"), true)), Scoring.ALL_OR_NOTHING, mode);
        FillAnswerGrader.GradeResult edgeSpaces = FillAnswerGrader.grade(
                trimCompatible, answers("  Spring Boot  ", ""), new BigDecimal("3"));
        if (mode == WhitespaceMode.EXACT) {
            assertFalse(edgeSpaces.fullyCorrect());
        } else {
            assertTrue(edgeSpaces.fullyCorrect());
            assertEquals(new BigDecimal("3.00"), edgeSpaces.score());
        }

        FillAnswerConfig perBlank = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring Boot"), true), new Blank(2, List.of("Boot"), true)),
                Scoring.PER_BLANK, mode);
        FillAnswerGrader.GradeResult partial = FillAnswerGrader.grade(
                perBlank, answers(spaced, "Boot"), new BigDecimal("3"));
        if (mode == WhitespaceMode.TRIM_COLLAPSE) {
            assertEquals(2, partial.correctBlanks());
            assertEquals(new BigDecimal("3.00"), partial.score());
            assertTrue(partial.fullyCorrect());
        } else {
            assertEquals(1, partial.correctBlanks());
            assertEquals(new BigDecimal("1.50"), partial.score());
            assertFalse(partial.fullyCorrect());
        }
    }

    @Test
    void trimModeDoesNotCollapseInternalSpaces() {
        FillAnswerConfig trim = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring Boot"), true)), Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM);
        FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(trim, answers("  Spring   Boot  ", ""), BigDecimal.TEN);
        assertEquals(0, result.correctBlanks());
        assertEquals(new BigDecimal("0.00"), result.score());

        FillAnswerConfig collapse = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring Boot"), true)), Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE);
        FillAnswerGrader.GradeResult collapsed = FillAnswerGrader.grade(collapse, answers("  Spring   Boot  ", ""), BigDecimal.TEN);
        assertEquals(1, collapsed.correctBlanks());
        assertEquals(new BigDecimal("10.00"), collapsed.score());
    }

    @Test
    void exactModeKeepsEdgeSpaces() {
        FillAnswerConfig exact = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring Boot"), true)), Scoring.ALL_OR_NOTHING, WhitespaceMode.EXACT);
        FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(exact, answers(" Spring Boot ", ""), BigDecimal.TEN);
        assertEquals(0, result.correctBlanks());
        assertFalse(result.fullyCorrect());
    }

    @Test
    void trimsUnicodeWhitespaceIncludingFullWidthSpaceAndNbsp() {
        FillAnswerConfig collapse = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring Boot"), true)), Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE);
        FillAnswerGrader.GradeResult fullWidth = FillAnswerGrader.grade(collapse,
                answers("\u3000Spring\u3000Boot\u3000", ""), BigDecimal.TEN);
        assertTrue(fullWidth.fullyCorrect());
        FillAnswerGrader.GradeResult noneBreak = FillAnswerGrader.grade(collapse,
                answers("\u00A0Spring\u00A0Boot\u00A0", ""), BigDecimal.TEN);
        assertTrue(noneBreak.fullyCorrect());
    }

    @Test
    void ignoreCaseUsesRootLocaleAndCanBeDisabled() {
        FillAnswerConfig ignore = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring"), true)), Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE);
        assertTrue(FillAnswerGrader.grade(ignore, answers("SPRING", ""), BigDecimal.TEN).fullyCorrect());

        FillAnswerConfig sensitive = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring"), false)), Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE);
        assertFalse(FillAnswerGrader.grade(sensitive, answers("spring", ""), BigDecimal.TEN).fullyCorrect());
        assertTrue(FillAnswerGrader.grade(sensitive, answers("Spring", ""), BigDecimal.TEN).fullyCorrect());
    }

    @Test
    void nfkcNormalizesFullWidthLatinCharacters() {
        FillAnswerConfig config = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring"), true)), Scoring.ALL_OR_NOTHING, WhitespaceMode.EXACT);
        assertTrue(FillAnswerGrader.grade(config, answers("\uFF33\uFF50\uFF52\uFF49\uFF4E\uFF47", ""), BigDecimal.TEN)
                .fullyCorrect());
    }

    @Test
    void multipleAcceptedAnswersMatchAny() {
        FillAnswerConfig config = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("Spring Boot", "SpringBoot"), true)), Scoring.ALL_OR_NOTHING,
                WhitespaceMode.TRIM_COLLAPSE);
        assertTrue(FillAnswerGrader.grade(config, answers("SPRINGBOOT", ""), BigDecimal.TEN).fullyCorrect());
        assertFalse(FillAnswerGrader.grade(config, answers("Spring", ""), BigDecimal.TEN).fullyCorrect());
    }

    @Test
    void unansweredAndBlankValuesNeverScore() {
        for (Scoring scoring : Scoring.values()) {
            FillAnswerConfig config = config(scoring, WhitespaceMode.TRIM_COLLAPSE);
            for (JsonNode node : List.of(
                    answers("", ""),
                    answers("   ", "\u3000"),
                    answers("\u00A0", "\t"),
                    objectMapper.createObjectNode())) {
                FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(config, node, BigDecimal.TEN);
                assertFalse(result.answered());
                assertFalse(result.fullyCorrect());
                assertEquals(0, result.correctBlanks());
                assertEquals(new BigDecimal("0.00"), result.score());
            }
            FillAnswerGrader.GradeResult nullJson = FillAnswerGrader.grade(config, null, BigDecimal.TEN);
            assertFalse(nullJson.answered());
            assertEquals(0, nullJson.correctBlanks());
            assertEquals(new BigDecimal("0.00"), nullJson.score());
        }
    }

    @Test
    void onlyBlankOneFilledCountsAsAnsweredButNotFullyCorrect() {
        FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(
                config(Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE),
                answers("Spring Boot", ""), BigDecimal.TEN);
        assertTrue(result.answered());
        assertFalse(result.fullyCorrect());
        assertEquals(1, result.correctBlanks());
        assertEquals(new BigDecimal("0.00"), result.score());
    }

    @Test
    void perBlankDecimalScoresRoundHalfUpToTwoDecimals() {
        FillAnswerConfig threeBlanks = new FillAnswerConfig(1, List.of(
                new Blank(1, List.of("A"), true),
                new Blank(2, List.of("B"), true),
                new Blank(3, List.of("C"), true)
        ), Scoring.PER_BLANK, WhitespaceMode.TRIM_COLLAPSE);

        FillAnswerGrader.GradeResult oneOfThree = FillAnswerGrader.grade(threeBlanks, answers("A", ""), new BigDecimal("1.00"));
        assertEquals(new BigDecimal("0.33"), oneOfThree.score());
        FillAnswerGrader.GradeResult twoOfThree = FillAnswerGrader.grade(
                threeBlanks, answers("A", "B"), new BigDecimal("1.00"));
        assertEquals(new BigDecimal("0.67"), twoOfThree.score());
        FillAnswerGrader.GradeResult full = FillAnswerGrader.grade(
                threeBlanks, objectMapper.valueToTree(java.util.Map.of("blanks", List.of(
                        java.util.Map.of("no", 1, "value", "A"),
                        java.util.Map.of("no", 2, "value", "B"),
                        java.util.Map.of("no", 3, "value", "C")))),
                new BigDecimal("2.50"));
        assertTrue(full.fullyCorrect());
        assertEquals(new BigDecimal("2.50"), full.score());

        FillAnswerConfig twoBlanks = new FillAnswerConfig(1, List.of(
                new Blank(1, List.of("A"), true), new Blank(2, List.of("B"), true)),
                Scoring.PER_BLANK, WhitespaceMode.TRIM_COLLAPSE);
        FillAnswerGrader.GradeResult half = FillAnswerGrader.grade(twoBlanks, answers("A", ""), new BigDecimal("2.50"));
        assertEquals(new BigDecimal("1.25"), half.score());
    }

    @Test
    void perBlankScoreNeverExceedsQuestionScore() {
        FillAnswerConfig oneBlank = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("A"), true)), Scoring.PER_BLANK, WhitespaceMode.TRIM_COLLAPSE);
        FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(oneBlank, answers("A", ""), new BigDecimal("5.556"));
        assertEquals(new BigDecimal("5.56"), result.score());
    }

    @Test
    void missingOrInvalidConfigReturnsControlled409() {
        JsonNode answers = answers("A", "");
        BusinessException nullConfig = assertThrows(BusinessException.class,
                () -> FillAnswerGrader.grade(null, answers, BigDecimal.TEN));
        assertEquals(409, nullConfig.getStatus().value());

        BusinessException emptyBlanks = assertThrows(BusinessException.class,
                () -> FillAnswerGrader.grade(new FillAnswerConfig(1, List.of(), Scoring.ALL_OR_NOTHING,
                        WhitespaceMode.TRIM_COLLAPSE), answers, BigDecimal.TEN));
        assertEquals(409, emptyBlanks.getStatus().value());

        BusinessException emptyAccepted = assertThrows(BusinessException.class,
                () -> FillAnswerGrader.grade(new FillAnswerConfig(1,
                        List.of(new Blank(1, List.of(), true)), Scoring.ALL_OR_NOTHING,
                        WhitespaceMode.TRIM_COLLAPSE), answers, BigDecimal.TEN));
        assertEquals(409, emptyAccepted.getStatus().value());

        BusinessException negativeScore = assertThrows(BusinessException.class,
                () -> FillAnswerGrader.grade(config(Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE),
                        answers, new BigDecimal("-1")));
        assertEquals(409, negativeScore.getStatus().value());
    }

    @Test
    void defaultScoringAndWhitespaceWhenNull() {
        FillAnswerConfig config = new FillAnswerConfig(1,
                List.of(new Blank(1, List.of("A"), true)), null, null);
        FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(
                config, answers(" a ", ""), new BigDecimal("4"));
        assertTrue(result.fullyCorrect());
        assertEquals(new BigDecimal("4.00"), result.score());
    }

    @Test
    void blankValueDetectionCoversUnicodeWhitespace() {
        assertTrue(FillAnswerGrader.isBlankValue(null));
        assertTrue(FillAnswerGrader.isBlankValue(""));
        assertTrue(FillAnswerGrader.isBlankValue(" \t\n\r"));
        assertTrue(FillAnswerGrader.isBlankValue("\u3000"));
        assertTrue(FillAnswerGrader.isBlankValue("\u00A0"));
        assertFalse(FillAnswerGrader.isBlankValue("a"));
    }

    @Test
    void malformedSubmittedJsonIsTreatedAsUnansweredNotCrash() {
        FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(
                config(Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE),
                objectMapper.createArrayNode(), BigDecimal.TEN);
        assertFalse(result.answered());
        assertEquals(new BigDecimal("0.00"), result.score());

        JsonNode wrongTypes = objectMapper.valueToTree(java.util.Map.of("blanks", List.of(
                java.util.Map.of("no", "one", "value", "Spring Boot"))));
        FillAnswerGrader.GradeResult another = FillAnswerGrader.grade(
                config(Scoring.ALL_OR_NOTHING, WhitespaceMode.TRIM_COLLAPSE), wrongTypes, BigDecimal.TEN);
        assertFalse(another.answered());
        assertEquals(0, another.correctBlanks());
    }
}