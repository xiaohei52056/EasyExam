package com.easyexam.file.dto;

import java.time.LocalDateTime;

/**
 * 文件响应只暴露随机 fileKey 与受控下载地址，不暴露物理路径、存储提供者和永久公开 URL。
 */
public record FileUploadResponse(
        String fileId,
        String fileKey,
        String kind,
        String originalName,
        String contentType,
        long sizeBytes,
        String sha256,
        String status,
        LocalDateTime uploadedAt,
        String url
) {
}