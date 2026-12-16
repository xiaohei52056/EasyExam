package com.easyexam.file.controller;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

import org.springframework.core.io.InputStreamResource;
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
        return FileDownloadResponseFactory.toResponse(download);
    }

    @DeleteMapping("/{fileKey}")
    public ApiResponse<FileDeleteResponse> delete(@PathVariable String fileKey) {
        return ApiResponse.ok(fileStorageService.delete(fileKey));
    }

    static String attachmentDisposition(String originalName) {
        return FileDownloadResponseFactory.attachmentDisposition(originalName);
    }
}