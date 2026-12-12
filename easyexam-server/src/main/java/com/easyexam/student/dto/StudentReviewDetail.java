package com.easyexam.student.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 学生历史答题详情。只在记录已交卷且阅卷完成、成绩开放后返回。
 * 该 DTO 允许包含标准答案和解析；不得复用于考试大厅、答题页或成绩汇总接口。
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
        List<StudentReviewQuestion> questions
) {
}
