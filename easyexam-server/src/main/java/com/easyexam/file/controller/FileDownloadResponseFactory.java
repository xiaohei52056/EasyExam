package com.easyexam.file.controller;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

import org.springframework.core.io.InputStreamResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import com.easyexam.file.entity.FileObject;
import com.easyexam.file.service.FileDownload;

/**
 * 文件下载响应统一构造器：通用文件接口与教师阅卷附件接口共用同一套安全响应头与文件名处理。
 */
public final class FileDownloadResponseFactory {

    private FileDownloadResponseFactory() {
    }

    public static ResponseEntity<InputStreamResource> toResponse(FileDownload download) {
        FileObject file = download.file();
        MediaType mediaType;
        try {
            mediaType = MediaType.parseMediaType(file.getContentType());
        } catch (IllegalArgumentException ex) {
            mediaType = MediaType.APPLICATION_OCTET_STREAM;
        }
        return ResponseEntity.ok()
                .contentType(mediaType)
                .contentLength(file.getSizeBytes())
                .header(HttpHeaders.CONTENT_DISPOSITION, attachmentDisposition(file.getOriginalName()))
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noStore().cachePrivate())
                .body(new InputStreamResource(download.content()));
    }

    public static String attachmentDisposition(String originalName) {
        String name = originalName == null ? "file" : originalName;
        String extension = "";
        int dot = name.lastIndexOf('.');
        if (dot > 0 && dot < name.length() - 1 && name.length() - dot <= 12) {
            extension = name.substring(dot).replaceAll("[^A-Za-z0-9.]", "");
        }
        String fallback = name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (fallback.isBlank() || fallback.chars().allMatch(ch -> ch == '_' || ch == '.')) {
            fallback = "file" + extension;
        }
        String encoded = URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20");
        return "attachment; filename=\"" + fallback + "\"; filename*=UTF-8''" + encoded;
    }
}