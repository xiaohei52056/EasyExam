package com.easyexam.grade.controller;

import org.springframework.core.io.InputStreamResource;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.easyexam.file.controller.FileDownloadResponseFactory;
import com.easyexam.grade.service.ReviewAttachmentAccessService;

/**
 * 教师人工阅卷专用 MEDIA 附件下载。通用 /api/files/{fileKey} 的本人访问策略保持不变。
 */
@RestController
@RequestMapping("/api/grading/attachments")
public class GradingAttachmentController {

    private final ReviewAttachmentAccessService reviewAttachmentAccessService;

    public GradingAttachmentController(ReviewAttachmentAccessService reviewAttachmentAccessService) {
        this.reviewAttachmentAccessService = reviewAttachmentAccessService;
    }

    @GetMapping("/{fileKey}")
    public ResponseEntity<InputStreamResource> download(@PathVariable String fileKey) {
        return FileDownloadResponseFactory.toResponse(
                reviewAttachmentAccessService.downloadForReview(fileKey));
    }
}