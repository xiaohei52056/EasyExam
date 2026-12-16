package com.easyexam.file.validation;

import com.easyexam.file.storage.FileKind;

/**
 * 已通过白名单、魔数、MIME、类别和大小校验的文件内容。
 */
public record ValidatedFile(
        byte[] content,
        String originalName,
        String extension,
        FileKind kind,
        String contentType,
        long sizeBytes,
        String sha256
) {
}