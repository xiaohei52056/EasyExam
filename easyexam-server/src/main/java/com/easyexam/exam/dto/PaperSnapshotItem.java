package com.easyexam.exam.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;

import com.easyexam.question.domain.GradingMode;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.question.dto.QuestionOption;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * 试卷/考试快照中的单题条目。
 *
 * <p>V1.1 在末尾追加 gradingMode 与 answerConfig，并保留旧 9 参数构造器：
 * 历史快照缺少这两个字段时反序列化为 null，读取方通过 {@link #effectiveGradingMode()} 按题型兜底推断。</p>
 */
public record PaperSnapshotItem(
        Long questionId,
        String type,
        String content,
        List<QuestionOption> options,
        String answer,
        String analysis,
        Integer difficulty,
        BigDecimal score,
        Integer sortOrder,
        String gradingMode,
        JsonNode answerConfig
) {

    /**
     * V1.0 兼容构造器：旧测试与旧数据构造点无需改动。
     */
    public PaperSnapshotItem(
            Long questionId,
            String type,
            String content,
            List<QuestionOption> options,
            String answer,
            String analysis,
            Integer difficulty,
            BigDecimal score,
            Integer sortOrder
    ) {
        this(questionId, type, content, options, answer, analysis, difficulty, score, sortOrder, null, null);
    }

    /**
     * 解析有效阅卷模式：优先使用快照中的显式值，缺失时按题型推导；未知题型保守按 AUTO 处理。
     */
    public String effectiveGradingMode() {
        if (gradingMode != null && !gradingMode.isBlank()) {
            String normalized = gradingMode.trim().toUpperCase(Locale.ROOT);
            if (GradingMode.AUTO.name().equals(normalized) || GradingMode.MANUAL.name().equals(normalized)) {
                return normalized;
            }
        }
        QuestionType questionType = QuestionType.fromCodeOrNull(type);
        if (questionType == null) {
            return GradingMode.AUTO.name();
        }
        return questionType.getGradingMode().name();
    }

    @JsonIgnore
    public boolean isManualGrading() {
        return GradingMode.MANUAL.name().equals(effectiveGradingMode());
    }
}