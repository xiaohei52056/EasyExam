package com.easyexam.question.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.easyexam.common.BusinessException;
import com.easyexam.question.dto.QuestionOption;

class QuestionAnswerNormalizerTest {

    @Test
    void normalizeOptionsUppercasesKeysAndSorts() {
        List<QuestionOption> result = QuestionAnswerNormalizer.normalizeOptions(List.of(
                new QuestionOption("c", " 第三项 "),
                new QuestionOption("a", "第一项"),
                new QuestionOption("b", "第二项")
        ));

        assertEquals(List.of("A", "B", "C"), result.stream().map(QuestionOption::key).toList());
        assertEquals("第三项", result.get(2).text());
    }

    @Test
    void singleAnswerMustBeOneOfOptions() {
        assertEquals("B", QuestionAnswerNormalizer.normalizeSingle(" b ", Set.of("A", "B")));
        assertThrows(BusinessException.class,
                () -> QuestionAnswerNormalizer.normalizeSingle("C", Set.of("A", "B")));
    }

    @Test
    void multipleAnswerIsDeduplicatedAndSorted() {
        assertEquals("A,C", QuestionAnswerNormalizer.normalizeMultiple(" c,a,c ", Set.of("A", "B", "C")));
        assertEquals("A,C", QuestionAnswerNormalizer.normalizeMultiple("AC", Set.of("A", "B", "C")));
        assertThrows(BusinessException.class,
                () -> QuestionAnswerNormalizer.normalizeMultiple("A", Set.of("A", "B", "C")));
    }

    @Test
    void judgeAnswerAcceptsChineseAndEnglishForms() {
        assertEquals("T", QuestionAnswerNormalizer.normalizeJudge("正确"));
        assertEquals("T", QuestionAnswerNormalizer.normalizeJudge("true"));
        assertEquals("F", QuestionAnswerNormalizer.normalizeJudge("错误"));
        assertEquals("F", QuestionAnswerNormalizer.normalizeJudge("false"));
        assertThrows(BusinessException.class, () -> QuestionAnswerNormalizer.normalizeJudge("maybe"));
    }
}
