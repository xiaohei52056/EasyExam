package com.easyexam.grade.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.grade.dto.ExamStatistics;
import com.easyexam.grade.dto.QuestionStatistics;
import com.easyexam.grade.dto.ScoreBucket;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.fasterxml.jackson.databind.ObjectMapper;

class GradeStatisticsCalculatorTest {

    private final GradeStatisticsCalculator calculator = new GradeStatisticsCalculator(new ObjectMapper());

    @Test
    void overviewUsesActualPaperTotalAndOnlyGradedRecords() {
        List<PaperSnapshotItem> snapshot = List.of(
                question(3L, "JUDGE", "40", 3),
                question(1L, "SINGLE", "100", 1),
                question(2L, "MULTIPLE", "60", 2));
        List<ExamRecord> records = List.of(
                record(1L, "SUBMITTED", "119"),
                record(2L, "SUBMITTED", "120"),
                record(3L, "SUBMITTED", "140"),
                record(4L, "TIMEOUT_SUBMITTED", "170"),
                record(5L, "SUBMITTED", "200"),
                record(6L, "IN_PROGRESS", "0"));

        List<AnswerRecord> answers = new ArrayList<>();
        for (long recordId = 1; recordId <= 5; recordId++) {
            answers.add(answer(recordId, 1L, "B", recordId == 1 ? 0 : 1));
        }
        answers.add(answer(1L, 2L, "A,C", 1));
        answers.add(answer(2L, 2L, "A,C", 1));
        answers.add(answer(3L, 2L, "A", 0));
        answers.add(answer(4L, 2L, "", 0));
        answers.add(answer(5L, 2L, " ", 0));
        for (long recordId = 1; recordId <= 4; recordId++) {
            answers.add(answer(recordId, 3L, "T", 1));
        }
        answers.add(answer(5L, 3L, "", 0));

        ExamStatistics stats = calculator.calculate(1L, "统计测试考试", snapshot, records, answers);

        assertEquals(new BigDecimal("200.00"), stats.paperTotalScore());
        assertEquals(6, stats.recordCount());
        assertEquals(5, stats.submittedCount());
        assertEquals(1, stats.unsubmittedCount());
        assertEquals(1, stats.timeoutCount());
        assertEquals(new BigDecimal("149.80"), stats.avgScore());
        assertEquals(new BigDecimal("200.00"), stats.maxScore());
        assertEquals(new BigDecimal("119.00"), stats.minScore());
        assertEquals(new BigDecimal("120.00"), stats.passScore());
        assertEquals(new BigDecimal("170.00"), stats.excellentScore());
        assertEquals(new BigDecimal("80.00"), stats.passRate());
        assertEquals(new BigDecimal("40.00"), stats.excellentRate());

        List<ScoreBucket> buckets = stats.scoreBuckets();
        assertEquals(List.of("0-59%", "60-69%", "70-79%", "80-89%", "90-100%"),
                buckets.stream().map(ScoreBucket::label).toList());
        assertEquals(List.of(1, 1, 1, 1, 1), buckets.stream().map(ScoreBucket::count).toList());

        List<QuestionStatistics> questions = stats.questions();
        assertEquals(3, questions.size());
        assertEquals(1L, questions.get(0).questionId());
        assertEquals(1, questions.get(0).questionNo());
        assertEquals(5, questions.get(0).answeredCount());
        assertEquals(4, questions.get(0).correctCount());
        assertEquals(new BigDecimal("80.00"), questions.get(0).correctRate());

        assertEquals(2L, questions.get(1).questionId());
        assertEquals(2, questions.get(1).questionNo());
        assertEquals("MULTIPLE", questions.get(1).type());
        assertEquals(3, questions.get(1).answeredCount());
        assertEquals(2, questions.get(1).correctCount());
        assertEquals(new BigDecimal("66.67"), questions.get(1).correctRate());

        assertEquals(4, questions.get(2).answeredCount());
        assertEquals(4, questions.get(2).correctCount());
        assertEquals(new BigDecimal("100.00"), questions.get(2).correctRate());
    }

    @Test
    void percentageBoundariesUseActualPaperTotal() {
        List<PaperSnapshotItem> snapshot = List.of(question(1L, "SINGLE", "100", 1));
        List<String> scores = List.of(
                "59.99", "60", "69.99", "70", "79.99", "80", "89.99", "90", "100");
        List<ExamRecord> records = new ArrayList<>();
        for (int index = 0; index < scores.size(); index++) {
            records.add(record(index + 1L, "SUBMITTED", scores.get(index)));
        }

        ExamStatistics stats = calculator.calculate(2L, "边界考试", snapshot, records, List.of());

        assertEquals(List.of(1, 2, 2, 2, 2),
                stats.scoreBuckets().stream().map(ScoreBucket::count).toList());
        assertEquals(new BigDecimal("60.00"), stats.passScore());
        assertEquals(new BigDecimal("85.00"), stats.excellentScore());
        assertEquals(new BigDecimal("88.89"), stats.passRate());
        assertEquals(new BigDecimal("33.33"), stats.excellentRate());
    }

    @Test
    void emptyExamReturnsNullRatesAndZeroBuckets() {
        List<PaperSnapshotItem> snapshot = List.of(
                question(1L, "SINGLE", "60", 1),
                question(2L, "MULTIPLE", "40", 2));

        ExamStatistics stats = calculator.calculate(3L, "空考试", snapshot, List.of(), List.of());

        assertEquals(new BigDecimal("100.00"), stats.paperTotalScore());
        assertEquals(0, stats.recordCount());
        assertEquals(0, stats.submittedCount());
        assertEquals(0, stats.unsubmittedCount());
        assertEquals(0, stats.timeoutCount());
        assertNull(stats.avgScore());
        assertNull(stats.maxScore());
        assertNull(stats.minScore());
        assertNull(stats.passRate());
        assertNull(stats.excellentRate());
        assertEquals(List.of(0, 0, 0, 0, 0),
                stats.scoreBuckets().stream().map(ScoreBucket::count).toList());
        assertEquals(2, stats.questions().size());
        assertEquals(0, stats.questions().get(0).answeredCount());
        assertEquals(0, stats.questions().get(0).correctCount());
        assertNull(stats.questions().get(0).correctRate());
    }

    @Test
    void questionAccuracySkipsUnansweredAndIgnoresInProgressRecords() {
        List<PaperSnapshotItem> snapshot = List.of(
                question(10L, "MULTIPLE", "50", 1),
                question(11L, "SINGLE", "50", 2));
        List<ExamRecord> records = List.of(
                record(1L, "SUBMITTED", "50"),
                record(2L, "SUBMITTED", "0"),
                record(3L, "IN_PROGRESS", "0"));
        List<AnswerRecord> answers = List.of(
                answer(1L, 10L, "A,C", 1),
                answer(2L, 10L, "A", 0),
                answer(3L, 10L, "A,C,D", 1));

        ExamStatistics stats = calculator.calculate(4L, "多选题统计", snapshot, records, answers);

        QuestionStatistics multiple = stats.questions().get(0);
        assertEquals(2, multiple.answeredCount());
        assertEquals(1, multiple.correctCount());
        assertEquals(new BigDecimal("50.00"), multiple.correctRate());

        QuestionStatistics single = stats.questions().get(1);
        assertEquals(0, single.answeredCount());
        assertEquals(0, single.correctCount());
        assertNull(single.correctRate());
    }

    @Test
    void nullScoreIsNotUsedInRateDenominator() {
        List<PaperSnapshotItem> snapshot = List.of(question(1L, "SINGLE", "100", 1));
        List<ExamRecord> records = List.of(
                record(1L, "SUBMITTED", "80"),
                record(2L, "SUBMITTED", null));

        ExamStatistics stats = calculator.calculate(5L, "空成绩防御", snapshot, records, List.of());

        assertEquals(2, stats.recordCount());
        assertEquals(2, stats.submittedCount());
        assertEquals(new BigDecimal("80.00"), stats.avgScore());
        assertEquals(new BigDecimal("100.00"), stats.passRate());
        assertEquals(new BigDecimal("0.00"), stats.excellentRate());
    }

    @Test
    void v11QuestionTypesUseStructuredAnswersForAnsweredCount() {
        List<PaperSnapshotItem> snapshot = List.of(
                question(20L, "FILL", "30", 1),
                question(21L, "SHORT", "30", 2),
                question(22L, "MEDIA", "40", 3));
        List<ExamRecord> records = List.of(record(1L, "SUBMITTED", "70"));
        AnswerRecord fill = answer(1L, 20L, "", 1);
        fill.setAnswerJson("{\"blanks\":[{\"no\":1,\"value\":\"Tomcat\"}]}");
        AnswerRecord blankFill = answer(2L, 20L, "", 0);
        blankFill.setAnswerJson("{\"blanks\":[{\"no\":1,\"value\":\"  \"}]}");
        AnswerRecord sh = answer(1L, 21L, "", 0);
        sh.setAnswerText("教师逐题评分并发布成绩");
        AnswerRecord md = answer(1L, 22L, "", 1);
        md.setAnswerJson("{\"attachmentKeys\":[\"f_demo\"]}");
        AnswerRecord mdEmpty = answer(3L, 22L, "", 0);
        mdEmpty.setAnswerJson("{\"attachmentKeys\":[]}");

        ExamStatistics stats = calculator.calculate(6L, "V1.1 七题型统计", snapshot, records,
                List.of(fill, blankFill, sh, md, mdEmpty));

        assertEquals(1, stats.questions().get(0).answeredCount());
        assertEquals(1, stats.questions().get(0).correctCount());
        assertEquals(new BigDecimal("100.00"), stats.questions().get(0).correctRate());
        assertEquals(1, stats.questions().get(1).answeredCount());
        assertEquals(0, stats.questions().get(1).correctCount());
        assertEquals(new BigDecimal("0.00"), stats.questions().get(1).correctRate());
        assertEquals(1, stats.questions().get(2).answeredCount());
        assertEquals(1, stats.questions().get(2).correctCount());
    }

    private ExamRecord record(long id, String status, String totalScore) {
        ExamRecord record = new ExamRecord();
        record.setId(id);
        record.setExamId(1L);
        record.setStudentId(id);
        record.setStatus(status);
        record.setTotalScore(totalScore == null ? null : new BigDecimal(totalScore));
        return record;
    }

    private AnswerRecord answer(long recordId, long questionId, String value, int correct) {
        AnswerRecord answer = new AnswerRecord();
        answer.setExamRecordId(recordId);
        answer.setQuestionId(questionId);
        answer.setAnswer(value);
        answer.setIsCorrect(correct);
        return answer;
    }

    private PaperSnapshotItem question(long id, String type, String score, int sortOrder) {
        return new PaperSnapshotItem(id, type, "题目 " + id, List.of(), "A,C", "解析", 1,
                new BigDecimal(score), sortOrder);
    }
}
