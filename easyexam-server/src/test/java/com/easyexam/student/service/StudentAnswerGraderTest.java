package com.easyexam.student.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.easyexam.common.BusinessException;
import com.easyexam.question.dto.QuestionOption;

class StudentAnswerGraderTest {

    private static final List<QuestionOption> OPTIONS = List.of(
            new QuestionOption("A", "选项 A"),
            new QuestionOption("B", "选项 B"),
            new QuestionOption("C", "选项 C")
    );

    @Test
    void singleAnswerRequiresExactMatch() {
        assertTrue(StudentAnswerGrader.isCorrect("SINGLE", "B", "B"));
        assertTrue(StudentAnswerGrader.isCorrect("SINGLE", " b ", "B"));
        assertFalse(StudentAnswerGrader.isCorrect("SINGLE", "A", "B"));
        assertFalse(StudentAnswerGrader.isCorrect("SINGLE", "A,C", "B"));
    }

    @Test
    void multipleAnswerUsesExactSetMatch() {
        assertTrue(StudentAnswerGrader.isCorrect("MULTIPLE", "C,A", "A,C"));
        assertTrue(StudentAnswerGrader.isCorrect("MULTIPLE", "A,C", "A,C"));
        assertFalse(StudentAnswerGrader.isCorrect("MULTIPLE", "A", "A,C"));
        assertFalse(StudentAnswerGrader.isCorrect("MULTIPLE", "A,B", "A,C"));
        assertFalse(StudentAnswerGrader.isCorrect("MULTIPLE", "A,C,D", "A,C"));
    }

    @Test
    void judgeAnswerSupportsCommonInputsButComparesCanonicalValue() {
        assertTrue(StudentAnswerGrader.isCorrect("JUDGE", "正确", "T"));
        assertTrue(StudentAnswerGrader.isCorrect("JUDGE", "TRUE", "T"));
        assertTrue(StudentAnswerGrader.isCorrect("JUDGE", "0", "F"));
        assertFalse(StudentAnswerGrader.isCorrect("JUDGE", "错误", "T"));
    }

    @Test
    void blankAnswerIsAlwaysWrong() {
        assertFalse(StudentAnswerGrader.isCorrect("SINGLE", null, "B"));
        assertFalse(StudentAnswerGrader.isCorrect("SINGLE", "  ", "B"));
        assertFalse(StudentAnswerGrader.isCorrect("MULTIPLE", "", "A,C"));
        assertFalse(StudentAnswerGrader.isCorrect("JUDGE", "", "T"));
    }

    @Test
    void saveNormalizesSingleAndMultipleAndJudge() {
        assertEquals("B", StudentAnswerGrader.normalizeForSave("SINGLE", " b ", OPTIONS));
        assertEquals("A,C", StudentAnswerGrader.normalizeForSave("MULTIPLE", "c, a", OPTIONS));
        assertEquals("A", StudentAnswerGrader.normalizeForSave("MULTIPLE", "A", OPTIONS));
        assertEquals("T", StudentAnswerGrader.normalizeForSave("JUDGE", "正确", List.of()));
        assertEquals("", StudentAnswerGrader.normalizeForSave("SINGLE", " ", OPTIONS));
    }

    @Test
    void saveRejectsInvalidOptionAndInvalidJudgeValue() {
        BusinessException single = assertThrows(BusinessException.class,
                () -> StudentAnswerGrader.normalizeForSave("SINGLE", "D", OPTIONS));
        assertEquals(400, single.getCode());
        BusinessException multiple = assertThrows(BusinessException.class,
                () -> StudentAnswerGrader.normalizeForSave("MULTIPLE", "A,D", OPTIONS));
        assertEquals(400, multiple.getCode());
        BusinessException judge = assertThrows(BusinessException.class,
                () -> StudentAnswerGrader.normalizeForSave("JUDGE", "maybe", List.of()));
        assertEquals(400, judge.getCode());
    }
}
