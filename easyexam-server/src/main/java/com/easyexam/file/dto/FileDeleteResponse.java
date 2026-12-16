package com.easyexam.file.dto;

public record FileDeleteResponse(
        String fileId,
        String fileKey,
        String status
) {
}