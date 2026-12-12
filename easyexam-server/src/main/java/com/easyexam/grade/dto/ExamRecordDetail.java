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
        List<ExamRecordQuestion> questions
) {
}
