package com.easyexam.grade.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.easyexam.question.dto.QuestionOption;
import com.easyexam.student.dto.StudentAttachmentView;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * 教师端答卷详情的逐题明细。
 *
 * <p>isCorrect / score 在 IN_PROGRESS 状态或人工题尚未 GRADED_MANUAL 时为 null，
 * 避免把未阅卷的默认值误当成 0 分。教师视角可看到标准答案、评分规则与学生作答（含 MEDIA 附件元数据），
 * 但附件下载仍需走教师阅卷授权接口。</p>
 */
public record ExamRecordQuestion(
        Long questionId,
        String type,
        String content,
        List<QuestionOption> options,
        String studentAnswer,
        String correctAnswer,
        Boolean isCorrect,
        BigDecimal score,
        BigDecimal questionScore,
        Integer sortOrder,
        String analysis,
        String gradingMode,
        String answerText,
        JsonNode answerJson,
        List<StudentAttachmentView> attachments,
        String gradingStatus,
        Long gradedBy,
        LocalDateTime gradedAt,
        String graderComment,
        JsonNode answerConfig,
        Boolean answered
) {
    /** V1.0 兼容构造器。 */
    public ExamRecordQuestion(
            Long questionId,
            String type,
            String content,
            List<QuestionOption> options,
            String studentAnswer,
            String correctAnswer,
            Boolean isCorrect,
            BigDecimal score,
            BigDecimal questionScore,
            Integer sortOrder,
            String analysis
    ) {
        this(questionId, type, content, options, studentAnswer, correctAnswer, isCorrect, score,
                questionScore, sortOrder, analysis, null, null, null, List.of(), null, null, null, null, null, null);
    }

    public ExamRecordQuestion {
        options = options == null ? List.of() : options;
        attachments = attachments == null ? List.of() : List.copyOf(attachments);
    }
}