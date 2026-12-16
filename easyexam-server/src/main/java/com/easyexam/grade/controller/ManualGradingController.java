package com.easyexam.grade.controller;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.easyexam.common.ApiResponse;
import com.easyexam.grade.dto.BatchReleaseResult;
import com.easyexam.grade.dto.ExamRecordDetail;
import com.easyexam.grade.dto.GradingExamSummary;
import com.easyexam.grade.dto.ManualGradeRequest;
import com.easyexam.grade.service.ManualGradingService;

/**
 * 教师人工阅卷与成绩发布接口。教师身份与考试归属均在服务层基于 JWT 当前用户二次校验。
 */
@RestController
@RequestMapping("/api")
public class ManualGradingController {

    private final ManualGradingService manualGradingService;

    public ManualGradingController(ManualGradingService manualGradingService) {
        this.manualGradingService = manualGradingService;
    }

    @GetMapping("/grading/exams")
    public ApiResponse<List<GradingExamSummary>> gradingExams() {
        return ApiResponse.ok(manualGradingService.listGradingExams());
    }

    @PutMapping("/exams/{examId}/records/{recordId}/answers/{questionId}/grade")
    public ApiResponse<ExamRecordDetail> grade(@PathVariable Long examId, @PathVariable Long recordId,
            @PathVariable Long questionId, @RequestBody ManualGradeRequest request) {
        return ApiResponse.ok(manualGradingService.grade(examId, recordId, questionId, request));
    }

    @PostMapping("/exams/{examId}/records/{recordId}/release")
    public ApiResponse<ExamRecordDetail> release(@PathVariable Long examId, @PathVariable Long recordId) {
        return ApiResponse.ok(manualGradingService.release(examId, recordId));
    }

    @PostMapping("/exams/{examId}/release-results")
    public ApiResponse<BatchReleaseResult> releaseAll(@PathVariable Long examId) {
        return ApiResponse.ok(manualGradingService.releaseAll(examId));
    }
}