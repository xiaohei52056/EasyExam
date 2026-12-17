package com.easyexam.exam.controller;

import org.springframework.web.bind.annotation.DeleteMapping;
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
import com.easyexam.exam.dto.ExamRequest;
import com.easyexam.exam.dto.ExamView;
import com.easyexam.exam.service.ExamService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/exams")
public class ExamController {

    private final ExamService examService;

    public ExamController(ExamService examService) {
        this.examService = examService;
    }

    @GetMapping
    public ApiResponse<PageResult<ExamView>> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) Long subjectId,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status) {
        return ApiResponse.ok(examService.list(page, size, subjectId, keyword, status));
    }

    @PostMapping
    public ApiResponse<ExamView> create(@Valid @RequestBody ExamRequest request) {
        return ApiResponse.ok(examService.create(request));
    }

    @GetMapping("/{id}")
    public ApiResponse<ExamView> detail(@PathVariable Long id) {
        return ApiResponse.ok(examService.detail(id));
    }

    @PutMapping("/{id}")
    public ApiResponse<ExamView> update(@PathVariable Long id, @Valid @RequestBody ExamRequest request) {
        return ApiResponse.ok(examService.update(id, request));
    }

    @PostMapping("/{id}/publish")
    public ApiResponse<ExamView> publish(@PathVariable Long id) {
        return ApiResponse.ok(examService.publish(id));
    }

    @PostMapping("/{id}/close")
    public ApiResponse<ExamView> close(@PathVariable Long id) {
        return ApiResponse.ok(examService.close(id));
    }

    @PostMapping("/{id}/copy")
    public ApiResponse<ExamView> copy(@PathVariable Long id) {
        return ApiResponse.ok(examService.copy(id));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        examService.delete(id);
        return ApiResponse.ok(null);
    }
}
