package com.easyexam.question.controller;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.easyexam.common.ApiResponse;
import com.easyexam.common.PageResult;
import com.easyexam.question.dto.QuestionAnswerCorrectionRequest;
import com.easyexam.question.dto.QuestionAnswerCorrectionResult;
import com.easyexam.question.dto.QuestionRequest;
import com.easyexam.question.dto.QuestionView;
import com.easyexam.question.service.QuestionAnswerCorrectionService;
import com.easyexam.question.service.QuestionService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/questions")
public class QuestionController {

    private final QuestionService questionService;
    private final QuestionAnswerCorrectionService answerCorrectionService;

    public QuestionController(QuestionService questionService,
            QuestionAnswerCorrectionService answerCorrectionService) {
        this.questionService = questionService;
        this.answerCorrectionService = answerCorrectionService;
    }

    @GetMapping
    public ApiResponse<PageResult<QuestionView>> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) Long subjectId,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Integer status,
            @RequestParam(required = false) Integer difficulty) {
        return ApiResponse.ok(questionService.list(page, size, subjectId, type, keyword, status, difficulty));
    }

    @PostMapping
    public ApiResponse<QuestionView> create(@Valid @RequestBody QuestionRequest request) {
        return ApiResponse.ok(questionService.create(request));
    }

    @GetMapping("/{id}")
    public ApiResponse<QuestionView> detail(@PathVariable Long id) {
        return ApiResponse.ok(questionService.detail(id));
    }

    @PutMapping("/{id}")
    public ApiResponse<QuestionView> update(@PathVariable Long id, @Valid @RequestBody QuestionRequest request) {
        return ApiResponse.ok(questionService.update(id, request));
    }

    @PutMapping("/{id}/answer")
    public ApiResponse<QuestionAnswerCorrectionResult> correctAnswer(@PathVariable Long id,
            @Valid @RequestBody QuestionAnswerCorrectionRequest request) {
        return ApiResponse.ok(answerCorrectionService.correctAnswer(id, request));
    }

    @PatchMapping("/{id}/status")
    public ApiResponse<QuestionView> updateStatus(@PathVariable Long id, @RequestParam Integer status) {
        return ApiResponse.ok(questionService.updateStatus(id, status));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        questionService.delete(id);
        return ApiResponse.ok(null);
    }
}
