package com.easyexam.grade.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.student.entity.AnswerRecord;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * 人工阅卷阶段统一的作答语义、最终成绩与状态统计纯计算器。
 *
 * <p>自动题分数只读；人工题分数来自 answer_record.score。每次由快照与答题记录全量重算，
 * 不做增量加减，保证幂等。分数统一 2 位小数 HALF_UP。</p>
 */
@Component
public class GradingScoreCalculator {

    public static final int SCORE_SCALE = 2;
    public static final String GRADED_MANUAL = "GRADED_MANUAL";

    private final ObjectMapper objectMapper;

    public GradingScoreCalculator(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public record ScoreSummary(
            BigDecimal objectiveScore,
            BigDecimal subjectiveScore,
            BigDecimal totalScore,
            int correctCount,
            int wrongCount,
            int unansweredCount,
            int questionCount,
            int manualQuestionCount,
            int pendingManualCount,
            int gradedManualCount,
            BigDecimal manualTotalScore,
            BigDecimal paperTotalScore
    ) {
    }

    public BigDecimal scale(BigDecimal value) {
        return value == null ? BigDecimal.ZERO.setScale(SCORE_SCALE, RoundingMode.HALF_UP)
                : value.setScale(SCORE_SCALE, RoundingMode.HALF_UP);
    }

    /**
     * 标准人工题型：SHORT / MEDIA / CODE。未知题型按快照阅卷模式兜底。
     */
    public boolean isManualItem(PaperSnapshotItem item) {
        if (item == null) {
            return false;
        }
        QuestionType type = QuestionType.fromCodeOrNull(item.type());
        if (type == null) {
            return item.isManualGrading();
        }
        return switch (type) {
            case SHORT, MEDIA, CODE -> true;
            default -> false;
        };
    }

    public boolean isManualAnswerType(PaperSnapshotItem item) {
        QuestionType type = item == null ? null : QuestionType.fromCodeOrNull(item.type());
        return type == QuestionType.SHORT || type == QuestionType.MEDIA || type == QuestionType.CODE;
    }

    /**
     * 按题型语义判断是否已作答；空白人工题视为未作答，但仍必须由教师评分，不能被自动计 0 绕过。
     */
    public boolean isAnswered(PaperSnapshotItem item, AnswerRecord answer) {
        if (item == null || answer == null) {
            return false;
        }
        QuestionType type = QuestionType.fromCodeOrNull(item.type());
        if (type == null) {
            return StringUtils.hasText(answer.getAnswer())
                    || StringUtils.hasText(answer.getAnswerText())
                    || !attachmentKeys(answer.getAnswerJson()).isEmpty();
        }
        return switch (type) {
            case SINGLE, MULTIPLE, JUDGE -> StringUtils.hasText(answer.getAnswer());
            case FILL -> hasMeaningfulFillAnswer(answer.getAnswerJson());
            case SHORT, CODE -> StringUtils.hasText(answer.getAnswerText());
            case MEDIA -> StringUtils.hasText(answer.getAnswerText())
                    || !attachmentKeys(answer.getAnswerJson()).isEmpty();
        };
    }

    public boolean isManualGraded(AnswerRecord answer) {
        return answer != null && GRADED_MANUAL.equals(normalizeStatus(answer.getGradingStatus()));
    }

    public String normalizeStatus(String raw) {
        return raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
    }

    /**
     * 全量重算记录分数、对错统计与人工阅卷进度。发现答案分数越界或汇总超过试卷总分时拒绝生成成绩。
     */
    public ScoreSummary calculate(List<PaperSnapshotItem> snapshot, List<AnswerRecord> answers) {
        List<PaperSnapshotItem> items = snapshot == null ? List.of() : snapshot;
        Map<Long, AnswerRecord> byQuestion = new HashMap<>();
        if (answers != null) {
            for (AnswerRecord answer : answers) {
                if (answer == null || answer.getQuestionId() == null) {
                    continue;
                }
                byQuestion.putIfAbsent(answer.getQuestionId(), answer);
            }
        }

        BigDecimal objective = BigDecimal.ZERO;
        BigDecimal subjective = BigDecimal.ZERO;
        BigDecimal manualTotal = BigDecimal.ZERO;
        BigDecimal paperTotal = BigDecimal.ZERO;
        int correct = 0;
        int wrong = 0;
        int unanswered = 0;
        int manualCount = 0;
        int pendingManual = 0;
        int gradedManual = 0;

        for (PaperSnapshotItem item : items) {
            if (item == null) {
                continue;
            }
            BigDecimal questionScore = scale(item.score());
            if (questionScore.signum() < 0) {
                throw new BusinessException(409, "试卷分值数据异常，不能计算成绩");
            }
            paperTotal = paperTotal.add(questionScore);
            AnswerRecord answer = byQuestion.get(item.questionId());
            BigDecimal answerScore = answer == null || answer.getScore() == null
                    ? BigDecimal.ZERO : scale(answer.getScore());
            if (answerScore.signum() < 0 || answerScore.compareTo(questionScore) > 0) {
                throw new BusinessException(409, "答题得分数据异常，不能计算成绩");
            }
            boolean manual = isManualItem(item);
            if (manual) {
                manualCount++;
                manualTotal = manualTotal.add(questionScore);
                subjective = subjective.add(answerScore);
                if (isManualGraded(answer)) {
                    gradedManual++;
                } else {
                    pendingManual++;
                }
            } else {
                objective = objective.add(answerScore);
            }

            boolean answered = isAnswered(item, answer);
            boolean fullScore = answered && answerScore.compareTo(questionScore) == 0;
            if (!answered) {
                unanswered++;
            } else if (fullScore) {
                correct++;
            } else {
                wrong++;
            }
        }

        BigDecimal scaledObjective = scale(objective);
        BigDecimal scaledSubjective = scale(subjective);
        BigDecimal total = scale(scaledObjective.add(scaledSubjective));
        BigDecimal scaledManualTotal = scale(manualTotal);
        BigDecimal scaledPaperTotal = scale(paperTotal);
        if (total.compareTo(scaledPaperTotal) > 0 || scaledSubjective.compareTo(scaledManualTotal) > 0) {
            throw new BusinessException(409, "成绩汇总超过试卷总分，不能计算成绩");
        }

        return new ScoreSummary(
                scaledObjective,
                scaledSubjective,
                total,
                correct,
                wrong,
                unanswered,
                items.size(),
                manualCount,
                pendingManual,
                gradedManual,
                scaledManualTotal,
                scaledPaperTotal);
    }

    private boolean hasMeaningfulFillAnswer(String answerJson) {
        JsonNode node = parseJson(answerJson);
        if (node == null || !node.isObject() || !node.has("blanks") || !node.get("blanks").isArray()) {
            return false;
        }
        for (JsonNode blank : node.get("blanks")) {
            if (blank != null && blank.isObject() && blank.hasNonNull("value")
                    && blank.get("value").isTextual() && StringUtils.hasText(blank.get("value").asText())) {
                return true;
            }
        }
        return false;
    }

    public List<String> attachmentKeys(String answerJson) {
        JsonNode node = parseJson(answerJson);
        if (node == null || !node.isObject() || !node.has("attachmentKeys") || !node.get("attachmentKeys").isArray()) {
            return List.of();
        }
        java.util.ArrayList<String> keys = new java.util.ArrayList<>();
        for (JsonNode keyNode : node.get("attachmentKeys")) {
            if (keyNode != null && keyNode.isTextual() && StringUtils.hasText(keyNode.asText())) {
                keys.add(keyNode.asText());
            }
        }
        return keys;
    }

    private JsonNode parseJson(String json) {
        if (!StringUtils.hasText(json)) {
            return null;
        }
        try {
            return objectMapper.readTree(json);
        } catch (Exception exception) {
            return null;
        }
    }
}