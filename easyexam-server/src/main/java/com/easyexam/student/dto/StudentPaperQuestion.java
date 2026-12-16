package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.easyexam.question.dto.QuestionOption;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * 学生答题页看到的题目（V1.1 七题型）。
 *
 * <p>安全边界：本 DTO 只允许携带白名单投影后的 answerConfig 与学生自己的作答。
 * 标准答案、参考答案、评分细则、内部备注、解析均不得出现在此 DTO 中。</p>
 */
public record StudentPaperQuestion(
        Long questionId,
        String type,
        String content,
        List<QuestionOption> options,
        BigDecimal score,
        Integer sortOrder,
        String selectedAnswer,
        boolean answered,
        String gradingMode,
        JsonNode answerConfig,
        String answerText,
        JsonNode answerJson,
        List<StudentAttachmentView> attachments,
        String gradingStatus
) {
    /** V1.0 兼容构造器。 */
    public StudentPaperQuestion(
            Long questionId,
            String type,
            String content,
            List<QuestionOption> options,
            BigDecimal score,
            Integer sortOrder,
            String selectedAnswer,
            boolean answered
    ) {
        this(questionId, type, content, options, score, sortOrder, selectedAnswer, answered,
                null, null, null, null, List.of(), null);
    }

    public StudentPaperQuestion {
        attachments = attachments == null ? List.of() : List.copyOf(attachments);
    }
}