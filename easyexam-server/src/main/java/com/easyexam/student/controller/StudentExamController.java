package com.easyexam.student.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.easyexam.common.ApiResponse;
import com.easyexam.common.PageResult;
import com.easyexam.student.dto.StudentAnswerSaveRequest;
import com.easyexam.student.dto.StudentAnswerSaveResult;
import com.easyexam.student.dto.StudentExamDetail;
import com.easyexam.student.dto.StudentExamPaper;
import com.easyexam.student.dto.StudentExamSummary;
import com.easyexam.student.dto.StudentResult;
import com.easyexam.student.dto.StudentReviewDetail;
import com.easyexam.student.service.StudentExamService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/student")
public class StudentExamController {

    private final StudentExamService studentExamService;

    public StudentExamController(StudentExamService studentExamService) {
        this.studentExamService = studentExamService;
    }

    @GetMapping("/exams")
    public ApiResponse<PageResult<StudentExamSummary>> exams(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        return ApiResponse.ok(studentExamService.listExams(page, size));
    }

    @GetMapping("/exams/{examId}")
    public ApiResponse<StudentExamDetail> exam(@PathVariable Long examId) {
        return ApiResponse.ok(studentExamService.detail(examId));
    }

    @PostMapping("/exams/{examId}/start")
    public ApiResponse<StudentExamPaper> start(@PathVariable Long examId) {
        return ApiResponse.ok(studentExamService.start(examId));
    }

    @GetMapping("/exam-records/{recordId}")
    public ApiResponse<StudentExamPaper> paper(@PathVariable Long recordId) {
        return ApiResponse.ok(studentExamService.paper(recordId));
    }

    @PutMapping("/exam-records/{recordId}/answers")
    public ApiResponse<StudentAnswerSaveResult> saveAnswers(
            @PathVariable Long recordId,
            @Valid @RequestBody StudentAnswerSaveRequest request) {
        return ApiResponse.ok(studentExamService.saveAnswers(recordId, request));
    }

    @PostMapping("/exam-records/{recordId}/submit")
    public ApiResponse<StudentResult> submit(@PathVariable Long recordId) {
        return ApiResponse.ok(studentExamService.submit(recordId));
    }

    @GetMapping("/exam-records/{recordId}/result")
    public ApiResponse<StudentResult> result(@PathVariable Long recordId) {
        return ApiResponse.ok(studentExamService.result(recordId));
    }

    @GetMapping("/exam-records/{recordId}/review")
    public ApiResponse<StudentReviewDetail> review(@PathVariable Long recordId) {
        return ApiResponse.ok(studentExamService.review(recordId));
    }

    @GetMapping("/history")
    public ApiResponse<PageResult<StudentResult>> history(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        return ApiResponse.ok(studentExamService.history(page, size));
    }
}
