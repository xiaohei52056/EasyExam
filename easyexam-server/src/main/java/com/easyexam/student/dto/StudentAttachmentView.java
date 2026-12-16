package com.easyexam.student.dto;

/**
 * 学生答题页可见的已绑定附件元数据。刻意不包含 storedPath、uploaderId 等内部字段。
 */
public record StudentAttachmentView(
        String fileKey,
        String kind,
        String originalName,
        String contentType,
        Long sizeBytes
) {
}