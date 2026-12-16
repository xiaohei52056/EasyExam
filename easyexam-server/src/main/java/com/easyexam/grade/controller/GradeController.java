package com.easyexam.grade.controller;

import java.io.IOException;
import java.math.BigDecimal;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.easyexam.common.ApiResponse;
import com.easyexam.common.PageResult;
import com.easyexam.grade.dto.ExamRecordDetail;
import com.easyexam.grade.dto.ExamRecordView;
import com.easyexam.grade.dto.ExamStatistics;
import com.easyexam.grade.service.GradeCsvExportService;
import com.easyexam.grade.service.GradeService;

import jakarta.servlet.http.HttpServletResponse;

/**
 * 教师端成绩接口。路径位于 /api/exams/** 下，沿用 SecurityConfig 的 TEACHER 权限。
 */
@RestController
@RequestMapping("/api/exams/{examId}")
public class GradeController {

    private final GradeService gradeService;
    private final GradeCsvExportService gradeCsvExportService;

    public GradeController(GradeService gradeService, GradeCsvExportService gradeCsvExportService) {
        this.gradeService = gradeService;
        this.gradeCsvExportService = gradeCsvExportService;
    }

    @GetMapping("/records")
    public ApiResponse<PageResult<ExamRecordView>> list(
            @PathVariable Long examId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) BigDecimal minScore,
            @RequestParam(required = false) BigDecimal maxScore,
            @RequestParam(required = false) String sortBy,
            @RequestParam(required = false) String order,
            @RequestParam(required = false) String gradingStatus,
            @RequestParam(required = false) String releaseStatus) {
        return ApiResponse.ok(gradeService.list(examId, page, size, keyword, status, minScore, maxScore,
                sortBy, order, gradingStatus, releaseStatus));
    }

    @GetMapping("/records/export")
    public void export(
            @PathVariable Long examId,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) BigDecimal minScore,
            @RequestParam(required = false) BigDecimal maxScore,
            @RequestParam(required = false) String sortBy,
            @RequestParam(required = false) String order,
            HttpServletResponse response) throws IOException {
        gradeCsvExportService.export(examId, keyword, status, minScore, maxScore, sortBy, order, response);
    }

    @GetMapping("/records/{recordId}")
    public ApiResponse<ExamRecordDetail> detail(@PathVariable Long examId, @PathVariable Long recordId) {
        return ApiResponse.ok(gradeService.detail(examId, recordId));
    }

    @GetMapping("/statistics")
    public ApiResponse<ExamStatistics> statistics(@PathVariable Long examId) {
        return ApiResponse.ok(gradeService.statistics(examId));
    }
}
