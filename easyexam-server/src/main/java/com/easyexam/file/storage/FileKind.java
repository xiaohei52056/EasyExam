package com.easyexam.file.storage;

import java.util.Locale;

/**
 * 第一版支持的四类答题附件，限额与 A0/A1-1 保持一致。
 */
public enum FileKind {
    IMAGE(5L * 1024 * 1024, "图片"),
    AUDIO(10L * 1024 * 1024, "音频"),
    VIDEO(20L * 1024 * 1024, "视频"),
    DOC(10L * 1024 * 1024, "文档");

    private final long maxBytes;
    private final String label;

    FileKind(long maxBytes, String label) {
        this.maxBytes = maxBytes;
        this.label = label;
    }

    public long maxBytes() {
        return maxBytes;
    }

    public String label() {
        return label;
    }

    public static FileKind parseOrNull(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return FileKind.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }
}