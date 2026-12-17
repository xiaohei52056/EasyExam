package com.easyexam.grade.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.grade.dto.ExamStatistics;
import com.easyexam.grade.dto.QuestionStatistics;
import com.easyexam.grade.dto.ScoreBucket;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * 成绩统计纯计算器。输入已加载的考试快照、考试记录和答题记录，不访问数据库。
 *
 * <p>口径：参考人数为全部考试记录；已交卷为 SUBMITTED / TIMEOUT_SUBMITTED；
 * 平均/最高/最低/及格率/优秀率只使用 totalScore 非空的已交卷记录。
 * 及格线为试卷总分 60%，优秀线为 85%，不假定总分 100。</p>
 */
@Component
public class GradeStatisticsCalculator {

    private static final Set<String> GRADED_STATUSES = Set.of("SUBMITTED", "TIMEOUT_SUBMITTED");
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal SIXTY = BigDecimal.valueOf(60);
    private static final BigDecimal SEVENTY = BigDecimal.valueOf(70);
    private static final BigDecimal EIGHTY = BigDecimal.valueOf(80);
    private static final BigDecimal NINETY = BigDecimal.valueOf(90);
    private static final BigDecimal PASS_PERCENT = BigDecimal.valueOf(60);
    private static final BigDecimal EXCELLENT_PERCENT = BigDecimal.valueOf(85);
    private static final BigDecimal PASS_RATIO = new BigDecimal("0.60");
    private static final BigDecimal EXCELLENT_RATIO = new BigDecimal("0.85");

    private final ObjectMapper objectMapper;

    public GradeStatisticsCalculator(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public ExamStatistics calculate(Long examId, String examTitle, List<PaperSnapshotItem> snapshot,
            List<ExamRecord> records, List<AnswerRecord> answers) {
        List<PaperSnapshotItem> questions = orderedSnapshot(snapshot);
        BigDecimal paperTotalScore = questions.stream()
                .map(item -> item.score() == null ? BigDecimal.ZERO : item.score())
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<ExamRecord> allRecords = records == null ? List.of()
                : records.stream().filter(Objects::nonNull).toList();
        List<ExamRecord> submittedRecords = allRecords.stream()
                .filter(record -> GRADED_STATUSES.contains(record.getStatus()))
                .toList();
        List<BigDecimal> validScores = submittedRecords.stream()
                .map(ExamRecord::getTotalScore)
                .filter(Objects::nonNull)
                .toList();

        int recordCount = allRecords.size();
        int submittedCount = submittedRecords.size();
        int unsubmittedCount = recordCount - submittedCount;
        int timeoutCount = (int) submittedRecords.stream()
                .filter(record -> "TIMEOUT_SUBMITTED".equals(record.getStatus()))
                .count();

        BigDecimal avgScore = average(validScores);
        BigDecimal maxScore = validScores.stream().max(Comparator.naturalOrder())
                .map(this::scaleScore).orElse(null);
        BigDecimal minScore = validScores.stream().min(Comparator.naturalOrder())
                .map(this::scaleScore).orElse(null);
        BigDecimal passScore = paperTotalScore.multiply(PASS_RATIO).setScale(2, RoundingMode.HALF_UP);
        BigDecimal excellentScore = paperTotalScore.multiply(EXCELLENT_RATIO).setScale(2, RoundingMode.HALF_UP);

        int passCount = (int) validScores.stream()
                .filter(score -> reachesPercent(score, paperTotalScore, PASS_PERCENT))
                .count();
        int excellentCount = (int) validScores.stream()
                .filter(score -> reachesPercent(score, paperTotalScore, EXCELLENT_PERCENT))
                .count();
        BigDecimal passRate = percent(passCount, validScores.size());
        BigDecimal excellentRate = percent(excellentCount, validScores.size());

        List<ScoreBucket> scoreBuckets = buildBuckets(validScores, paperTotalScore);
        List<QuestionStatistics> questionStatistics = buildQuestionStatistics(
                questions, submittedRecords, answers);

        return new ExamStatistics(
                examId,
                examTitle,
                scaleScore(paperTotalScore),
                recordCount,
                submittedCount,
                unsubmittedCount,
                timeoutCount,
                avgScore,
                maxScore,
                minScore,
                passScore,
                excellentScore,
                passRate,
                excellentRate,
                scoreBuckets,
                questionStatistics);
    }

    private List<PaperSnapshotItem> orderedSnapshot(List<PaperSnapshotItem> snapshot) {
        if (snapshot == null) {
            return List.of();
        }
        return snapshot.stream()
                .filter(Objects::nonNull)
                .sorted(Comparator
                        .comparing((PaperSnapshotItem item) -> item.sortOrder() == null ? 0 : item.sortOrder())
                        .thenComparing(PaperSnapshotItem::questionId))
                .toList();
    }

    private BigDecimal average(List<BigDecimal> scores) {
        if (scores.isEmpty()) {
            return null;
        }
        BigDecimal sum = scores.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        return sum.divide(BigDecimal.valueOf(scores.size()), 2, RoundingMode.HALF_UP);
    }

    private boolean reachesPercent(BigDecimal score, BigDecimal paperTotalScore, BigDecimal percent) {
        if (paperTotalScore.signum() <= 0) {
            return false;
        }
        return score.multiply(HUNDRED).compareTo(paperTotalScore.multiply(percent)) >= 0;
    }

    private List<ScoreBucket> buildBuckets(List<BigDecimal> scores, BigDecimal paperTotalScore) {
        int[] counts = new int[5];
        if (paperTotalScore.signum() > 0) {
            for (BigDecimal score : scores) {
                BigDecimal scaled = score.multiply(HUNDRED);
                if (scaled.compareTo(paperTotalScore.multiply(SIXTY)) < 0) {
                    counts[0]++;
                } else if (scaled.compareTo(paperTotalScore.multiply(SEVENTY)) < 0) {
                    counts[1]++;
                } else if (scaled.compareTo(paperTotalScore.multiply(EIGHTY)) < 0) {
                    counts[2]++;
                } else if (scaled.compareTo(paperTotalScore.multiply(NINETY)) < 0) {
                    counts[3]++;
                } else {
                    counts[4]++;
                }
            }
        }
        return List.of(
                new ScoreBucket("0-59%", BigDecimal.ZERO, SIXTY, counts[0]),
                new ScoreBucket("60-69%", SIXTY, SEVENTY, counts[1]),
                new ScoreBucket("70-79%", SEVENTY, EIGHTY, counts[2]),
                new ScoreBucket("80-89%", EIGHTY, NINETY, counts[3]),
                new ScoreBucket("90-100%", NINETY, HUNDRED, counts[4]));
    }

    private List<QuestionStatistics> buildQuestionStatistics(List<PaperSnapshotItem> questions,
            List<ExamRecord> submittedRecords, List<AnswerRecord> answers) {
        Map<Long, Map<Long, AnswerRecord>> answersByRecord = new HashMap<>();
        if (answers != null) {
            for (AnswerRecord answer : answers) {
                if (answer == null || answer.getExamRecordId() == null || answer.getQuestionId() == null) {
                    continue;
                }
                answersByRecord
                        .computeIfAbsent(answer.getExamRecordId(), key -> new HashMap<>())
                        .put(answer.getQuestionId(), answer);
            }
        }

        List<Long> gradedRecordIds = submittedRecords.stream().map(ExamRecord::getId).toList();
        return java.util.stream.IntStream.range(0, questions.size())
                .mapToObj(index -> {
                    PaperSnapshotItem item = questions.get(index);
                    int answeredCount = 0;
                    int correctCount = 0;
                    for (Long recordId : gradedRecordIds) {
                        AnswerRecord answer = answersByRecord
                                .getOrDefault(recordId, Map.of())
                                .get(item.questionId());
                        if (answer == null || !isAnswered(answer)) {
                            continue;
                        }
                        answeredCount++;
                        if (Integer.valueOf(1).equals(answer.getIsCorrect())) {
                            correctCount++;
                        }
                    }
                    return new QuestionStatistics(
                            item.questionId(),
                            index + 1,
                            item.type(),
                            answeredCount,
                            correctCount,
                            percent(correctCount, answeredCount));
                })
                .toList();
    }

    /**
     * 兼容 V1.1 七题型：客观题文本、人工题长文本、填空题 blanks 与多媒体附件键都视为已作答。
     */
    private boolean isAnswered(AnswerRecord answer) {
        if (StringUtils.hasText(answer.getAnswer()) || StringUtils.hasText(answer.getAnswerText())) {
            return true;
        }
        String rawJson = answer.getAnswerJson();
        if (!StringUtils.hasText(rawJson)) {
            return false;
        }
        try {
            JsonNode node = objectMapper.readTree(rawJson);
            if (node == null || !node.isObject()) {
                return false;
            }
            JsonNode blanks = node.get("blanks");
            if (blanks != null && blanks.isArray()) {
                for (JsonNode blank : blanks) {
                    if (blank != null && blank.hasNonNull("value") && StringUtils.hasText(blank.get("value").asText())) {
                        return true;
                    }
                }
            }
            JsonNode keys = node.get("attachmentKeys");
            if (keys != null && keys.isArray() && keys.size() > 0) {
                return true;
            }
        } catch (Exception ignored) {
            return false;
        }
        return false;
    }

    private BigDecimal percent(int numerator, int denominator) {
        if (denominator <= 0) {
            return null;
        }
        return BigDecimal.valueOf(numerator)
                .multiply(HUNDRED)
                .divide(BigDecimal.valueOf(denominator), 2, RoundingMode.HALF_UP);
    }

    private BigDecimal scaleScore(BigDecimal score) {
        return score.setScale(2, RoundingMode.HALF_UP);
    }
}
