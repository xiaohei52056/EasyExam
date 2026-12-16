package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 学生历史答题详情。只在记录已交卷、阅卷完成且成绩已发布后返回。
 * 该 DTO 允许包含标准答案、解析与人工评分结果；不得复用于答题页或成绩汇总接口。
 */
public record StudentReviewDetail(
        Long recordId,
        Long examId,
        String examTitle,
        String studentName,
        BigDecimal totalScore,
        BigDecimal earnedScore,
        Integer correctCount,
        Integer wrongCount,
        Integer unansweredCount,
        Integer questionCount,
        LocalDateTime submitTime,
        String reviewStatus,
        List<StudentReviewQuestion> questions,
        BigDecimal subjectiveScore,
        String gradingStatus,
        String releaseStatus
) {
    /** V1.0 兼容构造器。 */
    public StudentReviewDetail(
            Long recordId,
            Long examId,
            String examTitle,
            String studentName,
            BigDecimal totalScore,
            BigDecimal earnedScore,
            Integer correctCount,
            Integer wrongCount,
            Integer unansweredCount,
            Integer questionCount,
            LocalDateTime submitTime,
            String reviewStatus,
            List<StudentReviewQuestion> questions
    ) {
        this(recordId, examId, examTitle, studentName, totalScore, earnedScore, correctCount, wrongCount,
                unansweredCount, questionCount, submitTime, reviewStatus, questions,
                BigDecimal.ZERO, "AUTO_COMPLETED", "PUBLISHED");
    }
}