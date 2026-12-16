package com.easyexam.file.controller;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

import org.springframework.core.io.InputStreamResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.easyexam.common.ApiResponse;
import com.easyexam.file.dto.FileDeleteResponse;
import com.easyexam.file.dto.FileUploadResponse;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.service.FileDownload;
import com.easyexam.file.service.FileStorageService;

@RestController
@RequestMapping("/api/files")
public class FileController {

    private final FileStorageService fileStorageService;

    public FileController(FileStorageService fileStorageService) {
        this.fileStorageService = fileStorageService;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<FileUploadResponse> upload(@RequestPart("file") MultipartFile file,
                                                  @RequestParam(value = "kind", required = false) String kind) {
        return ApiResponse.ok(fileStorageService.upload(file, kind));
    }

    @GetMapping("/{fileKey}")
    public ResponseEntity<InputStreamResource> download(@PathVariable String fileKey) {
        FileDownload download = fileStorageService.download(fileKey);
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

    @DeleteMapping("/{fileKey}")
    public ApiResponse<FileDeleteResponse> delete(@PathVariable String fileKey) {
        return ApiResponse.ok(fileStorageService.delete(fileKey));
    }

    static String attachmentDisposition(String originalName) {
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