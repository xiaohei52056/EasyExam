package com.easyexam.grade.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 教师端单份答卷详情。仅教师本人发布的考试可访问。
 */
public record ExamRecordDetail(
        Long recordId,
        Long examId,
        String examTitle,
        Long paperId,
        BigDecimal paperTotalScore,
        Long studentId,
        String studentName,
        String studentUsername,
        String status,
        LocalDateTime startTime,
        LocalDateTime deadline,
        LocalDateTime submitTime,
        BigDecimal objectiveScore,
        BigDecimal totalScore,
        Integer correctCount,
        Integer wrongCount,
        Integer unansweredCount,
        Integer questionCount,
        List<ExamRecordQuestion> questions,
        BigDecimal subjectiveScore,
        String gradingStatus,
        String releaseStatus,
        LocalDateTime releasedAt,
        Long releasedBy,
        Integer pendingManualCount,
        Integer manualQuestionCount,
        BigDecimal manualTotalScore
) {
    /** V1.0 兼容构造器。 */
    public ExamRecordDetail(
            Long recordId,
            Long examId,
            String examTitle,
            Long paperId,
            BigDecimal paperTotalScore,
            Long studentId,
            String studentName,
            String studentUsername,
            String status,
            LocalDateTime startTime,
            LocalDateTime deadline,
            LocalDateTime submitTime,
            BigDecimal objectiveScore,
            BigDecimal totalScore,
            Integer correctCount,
            Integer wrongCount,
            Integer unansweredCount,
            Integer questionCount,
            List<ExamRecordQuestion> questions
    ) {
        this(recordId, examId, examTitle, paperId, paperTotalScore, studentId, studentName, studentUsername,
                status, startTime, deadline, submitTime, objectiveScore, totalScore, correctCount, wrongCount,
                unansweredCount, questionCount, questions,
                null, null, null, null, null, null, null, null);
    }
}