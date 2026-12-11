package com.easyexam.subject.controller;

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
import com.easyexam.subject.dto.SubjectRequest;
import com.easyexam.subject.dto.SubjectView;
import com.easyexam.subject.service.SubjectService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/subjects")
public class SubjectController {

    private final SubjectService subjectService;

    public SubjectController(SubjectService subjectService) {
        this.subjectService = subjectService;
    }

    @GetMapping
    public ApiResponse<PageResult<SubjectView>> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Integer status) {
        return ApiResponse.ok(subjectService.list(page, size, keyword, status));
    }

    @PostMapping
    public ApiResponse<SubjectView> create(@Valid @RequestBody SubjectRequest request) {
        return ApiResponse.ok(subjectService.create(request));
    }

    @GetMapping("/{id}")
    public ApiResponse<SubjectView> detail(@PathVariable Long id) {
        return ApiResponse.ok(subjectService.detail(id));
    }

    @PutMapping("/{id}")
    public ApiResponse<SubjectView> update(@PathVariable Long id, @Valid @RequestBody SubjectRequest request) {
        return ApiResponse.ok(subjectService.update(id, request));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        subjectService.delete(id);
        return ApiResponse.ok(null);
    }
}
