package com.easyexam.grade.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.student.entity.AnswerRecord;
import com.fasterxml.jackson.databind.ObjectMapper;

class GradingScoreCalculatorTest {

    private GradingScoreCalculator calculator;

    @BeforeEach
    void setUp() {
        calculator = new GradingScoreCalculator(new ObjectMapper().findAndRegisterModules());
    }

    @Test
    void calculatesObjectiveSubjectiveCountsAndPendingIdempotently() {
        List<PaperSnapshotItem> snapshot = List.of(
                item(1L, "SINGLE", "4.00", 1),
                item(2L, "FILL", "4.00", 2),
                item(3L, "SHORT", "6.00", 3),
                item(4L, "MEDIA", "4.00", 4),
                item(5L, "CODE", "6.00", 5));
        AnswerRecord shortAnswer = answer(3L, "SHORT", null, "4.00", "GRADED_MANUAL", null);
        shortAnswer.setAnswerText("简答作答");
        AnswerRecord codeAnswer = answer(5L, "CODE", null, "5.55", "GRADED_MANUAL", null);
        codeAnswer.setAnswerText("System.out.println(1);");
        List<AnswerRecord> answers = List.of(
                answer(1L, "SINGLE", "A", "4.00", "AUTO_GRADED", null),
                answer(2L, "FILL", null, "2.00", "AUTO_GRADED", "{\"blanks\":[{\"value\":\"x\"}]}"),
                shortAnswer,
                answer(4L, "MEDIA", null, "0.00", "PENDING_MANUAL", null),
                codeAnswer);

        GradingScoreCalculator.ScoreSummary summary = calculator.calculate(snapshot, answers);

        assertThat(summary.objectiveScore()).isEqualByComparingTo("6.00");
        assertThat(summary.subjectiveScore()).isEqualByComparingTo("9.55");
        assertThat(summary.totalScore()).isEqualByComparingTo("15.55");
        assertThat(summary.correctCount()).isEqualTo(1);
        assertThat(summary.wrongCount()).isEqualTo(3);
        assertThat(summary.unansweredCount()).isEqualTo(1);
        assertThat(summary.questionCount()).isEqualTo(5);
        assertThat(summary.manualQuestionCount()).isEqualTo(3);
        assertThat(summary.pendingManualCount()).isEqualTo(1);
        assertThat(summary.gradedManualCount()).isEqualTo(2);
        assertThat(summary.manualTotalScore()).isEqualByComparingTo("16.00");
        assertThat(summary.paperTotalScore()).isEqualByComparingTo("24.00");

        GradingScoreCalculator.ScoreSummary again = calculator.calculate(snapshot, answers);
        assertThat(again).isEqualTo(summary);
    }

    @Test
    void roundsHalfUpToTwoDecimals() {
        List<PaperSnapshotItem> snapshot = List.of(item(1L, "FILL", "2.00", 1));
        List<AnswerRecord> answers = List.of(
                answer(1L, "FILL", null, "1.005", "AUTO_GRADED", "{\"blanks\":[{\"value\":\"x\"}]}"));

        GradingScoreCalculator.ScoreSummary summary = calculator.calculate(snapshot, answers);

        assertThat(summary.objectiveScore()).isEqualByComparingTo("1.01");
        assertThat(summary.totalScore()).isEqualByComparingTo("1.01");
    }

    @Test
    void rejectsNegativeOrOverMaxAnswerScore() {
        List<PaperSnapshotItem> snapshot = List.of(item(1L, "SHORT", "5.00", 1));

        assertThatThrownBy(() -> calculator.calculate(snapshot,
                List.of(answer(1L, "SHORT", null, "-0.01", "GRADED_MANUAL", null))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("答题得分数据异常");
        assertThatThrownBy(() -> calculator.calculate(snapshot,
                List.of(answer(1L, "SHORT", null, "5.01", "GRADED_MANUAL", null))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("答题得分数据异常");
    }

    @Test
    void blankManualAnswerIsUnansweredButStillPendingManual() {
        List<PaperSnapshotItem> snapshot = List.of(item(1L, "MEDIA", "10.00", 1));
        List<AnswerRecord> answers = List.of(answer(1L, "MEDIA", null, "0.00", "PENDING_MANUAL", null));

        assertThat(calculator.isAnswered(snapshot.get(0), answers.get(0))).isFalse();
        GradingScoreCalculator.ScoreSummary summary = calculator.calculate(snapshot, answers);
        assertThat(summary.unansweredCount()).isEqualTo(1);
        assertThat(summary.pendingManualCount()).isEqualTo(1);
        assertThat(summary.gradedManualCount()).isZero();
        assertThat(summary.totalScore()).isEqualByComparingTo("0.00");
    }

    @Test
    void mediaAttachmentKeyCountsAsAnswered() {
        PaperSnapshotItem media = item(1L, "MEDIA", "10.00", 1);
        AnswerRecord answer = answer(1L, "MEDIA", null, "0.00", "PENDING_MANUAL",
                "{\"attachmentKeys\":[\"f_0123456789abcdef0123456789abcdef\"]}");

        assertThat(calculator.isAnswered(media, answer)).isTrue();
    }

    private PaperSnapshotItem item(Long id, String type, String score, int order) {
        return new PaperSnapshotItem(id, type, "题干" + id, List.of(), "", "", 1,
                new BigDecimal(score), order);
    }

    private AnswerRecord answer(Long questionId, String type, String legacyAnswer, String score,
            String status, String answerJson) {
        AnswerRecord answer = new AnswerRecord();
        answer.setQuestionId(questionId);
        answer.setQuestionType(type);
        answer.setAnswer(legacyAnswer);
        answer.setScore(new BigDecimal(score));
        answer.setGradingStatus(status);
        answer.setAnswerJson(answerJson);
        return answer;
    }
}