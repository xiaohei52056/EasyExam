package com.easyexam.grade.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 教师端成绩列表行。只包含成绩汇总，不包含题目内容与标准答案。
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
        Integer questionCount
) {
}
