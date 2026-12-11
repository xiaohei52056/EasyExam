package com.easyexam.paper.controller;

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
import com.easyexam.paper.dto.PaperRequest;
import com.easyexam.paper.dto.PaperView;
import com.easyexam.paper.service.PaperService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/papers")
public class PaperController {

    private final PaperService paperService;

    public PaperController(PaperService paperService) {
        this.paperService = paperService;
    }

    @GetMapping
    public ApiResponse<PageResult<PaperView>> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) Long subjectId,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status) {
        return ApiResponse.ok(paperService.list(page, size, subjectId, keyword, status));
    }

    @PostMapping
    public ApiResponse<PaperView> create(@Valid @RequestBody PaperRequest request) {
        return ApiResponse.ok(paperService.create(request));
    }

    @GetMapping("/{id}")
    public ApiResponse<PaperView> detail(@PathVariable Long id) {
        return ApiResponse.ok(paperService.detail(id));
    }

    @PutMapping("/{id}")
    public ApiResponse<PaperView> update(@PathVariable Long id, @Valid @RequestBody PaperRequest request) {
        return ApiResponse.ok(paperService.update(id, request));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        paperService.delete(id);
        return ApiResponse.ok(null);
    }
}
