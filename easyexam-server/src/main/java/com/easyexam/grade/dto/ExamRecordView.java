package com.easyexam.grade.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 教师端成绩/阅卷列表行。只包含成绩汇总与阅卷状态，不包含题目内容与标准答案。
 */
public record ExamRecordView(
        Long recordId,
        Long examId,
        String examTitle,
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
        BigDecimal subjectiveScore,
        String gradingStatus,
        String releaseStatus,
        LocalDateTime releasedAt,
        Long releasedBy
) {
    /** V1.0 兼容构造器。 */
    public ExamRecordView(
            Long recordId,
            Long examId,
            String examTitle,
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
            Integer questionCount
    ) {
        this(recordId, examId, examTitle, studentId, studentName, studentUsername, status,
                startTime, deadline, submitTime, objectiveScore, totalScore, correctCount, wrongCount,
                unansweredCount, questionCount, null, null, null, null, null);
    }
}