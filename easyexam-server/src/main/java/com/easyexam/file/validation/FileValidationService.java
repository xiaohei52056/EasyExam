package com.easyexam.file.validation;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import com.easyexam.common.BusinessException;
import com.easyexam.file.config.FileStorageProperties;
import com.easyexam.file.storage.FileKind;

/**
 * 上传文件安全校验：原始文件名清理、扩展名白名单、魔数识别、MIME 兼容性、类别与大小限制。
 */
@Service
public class FileValidationService {

    private static final int MAX_ORIGINAL_NAME_LENGTH = 180;

    private final long configuredMaxBytes;
    private final Map<String, FileTypeSpec> specsByExtension;
    private final Set<String> allowedExtensions;

    public FileValidationService(FileStorageProperties properties) {
        if (properties == null || properties.getMaxSize() == null || properties.getMaxSize().toBytes() <= 0) {
            throw new IllegalStateException("easyexam.file.max-size 配置非法");
        }
        this.configuredMaxBytes = properties.getMaxSize().toBytes();
        Map<String, FileTypeSpec> all = buildTypeSpecs();
        this.specsByExtension = Map.copyOf(all);
        Set<String> allowed = new HashSet<>();
        List<String> configured = properties.getAllowedTypes();
        if (configured == null || configured.isEmpty()) {
            throw new IllegalStateException("easyexam.file.allowed-types 不能为空");
        }
        for (String raw : configured) {
            String ext = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
            if (!all.containsKey(ext)) {
                throw new IllegalStateException("easyexam.file.allowed-types 包含不支持的扩展名: " + raw);
            }
            allowed.add(ext);
        }
        this.allowedExtensions = Set.copyOf(allowed);
    }

    public ValidatedFile validate(MultipartFile file, String kindHint) {
        if (file == null || file.isEmpty() || file.getSize() <= 0) {
            throw new BusinessException(400, "文件不能为空");
        }
        if (file.getSize() > configuredMaxBytes) {
            throw new BusinessException(413, "文件大小超过允许上限");
        }
        String originalName = sanitizeFilename(file.getOriginalFilename());
        String extension = extractExtension(originalName);
        if (!StringUtils.hasText(extension) || !allowedExtensions.contains(extension)) {
            throw new BusinessException(400, "不支持的文件类型");
        }
        FileTypeSpec spec = specsByExtension.get(extension);
        if (file.getSize() > spec.maxBytes()) {
            throw new BusinessException(413, spec.kind().label() + "大小不能超过 " + (spec.maxBytes() / (1024 * 1024)) + "MB");
        }
        byte[] content;
        try {
            content = file.getBytes();
        } catch (IOException ex) {
            throw new BusinessException(400, "文件读取失败");
        }
        if (content.length == 0) {
            throw new BusinessException(400, "文件不能为空");
        }
        if (content.length > configuredMaxBytes) {
            throw new BusinessException(413, "文件大小超过允许上限");
        }
        if (content.length > spec.maxBytes()) {
            throw new BusinessException(413, spec.kind().label() + "大小不能超过 " + (spec.maxBytes() / (1024 * 1024)) + "MB");
        }
        if (!magicMatches(extension, content)) {
            throw new BusinessException(400, "文件内容与扩展名不匹配");
        }
        String declaredMime = normalizeMime(file.getContentType());
        if (!isMimeCompatible(spec, declaredMime)) {
            throw new BusinessException(400, "文件 MIME 类型与内容不匹配");
        }
        FileKind hintedKind = null;
        if (StringUtils.hasText(kindHint)) {
            hintedKind = FileKind.parseOrNull(kindHint);
            if (hintedKind == null) {
                throw new BusinessException(400, "不支持的文件类别");
            }
            if (hintedKind != spec.kind()) {
                throw new BusinessException(400, "文件类别与内容不匹配");
            }
        }
        String sha256 = sha256Hex(content);
        return new ValidatedFile(content, originalName, extension, spec.kind(), spec.canonicalMime(),
                content.length, sha256);
    }

    public String sanitizeFilename(String raw) {
        if (raw == null) {
            return "file";
        }
        String name = raw.replace('\\', '/');
        int lastSlash = name.lastIndexOf('/');
        if (lastSlash >= 0) {
            name = name.substring(lastSlash + 1);
        }
        StringBuilder cleaned = new StringBuilder(name.length());
        for (int i = 0; i < name.length(); i++) {
            char ch = name.charAt(i);
            if (ch < 32 || ch == 127 || ch == '"' || ch == '\'' || ch == '<' || ch == '>' || ch == '|'
                    || ch == '?' || ch == '*') {
                continue;
            }
            cleaned.append(ch);
        }
        String result = cleaned.toString().trim();
        while (result.startsWith(".")) {
            result = result.substring(1);
        }
        if (result.isBlank()) {
            return "file";
        }
        if (result.length() > MAX_ORIGINAL_NAME_LENGTH) {
            String ext = extractExtension(result);
            if (StringUtils.hasText(ext) && ext.length() + 1 < MAX_ORIGINAL_NAME_LENGTH) {
                int keep = MAX_ORIGINAL_NAME_LENGTH - ext.length() - 1;
                result = result.substring(0, keep) + "." + ext;
            } else {
                result = result.substring(0, MAX_ORIGINAL_NAME_LENGTH);
            }
        }
        return result;
    }

    public String extractExtension(String filename) {
        if (filename == null) {
            return "";
        }
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) {
            return "";
        }
        return filename.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private String normalizeMime(String raw) {
        if (raw == null) {
            return "";
        }
        String value = raw.trim().toLowerCase(Locale.ROOT);
        int semicolon = value.indexOf(';');
        if (semicolon >= 0) {
            value = value.substring(0, semicolon).trim();
        }
        return value;
    }

    private boolean isMimeCompatible(FileTypeSpec spec, String declaredMime) {
        if (!StringUtils.hasText(declaredMime) || "application/octet-stream".equals(declaredMime)) {
            return true;
        }
        return spec.acceptedMimes().contains(declaredMime);
    }

    private String sha256Hex(byte[] content) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(content));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 不可用", ex);
        }
    }

    private static boolean magicMatches(String extension, byte[] bytes) {
        return switch (extension) {
            case "jpg", "jpeg" -> startsWith(bytes, 0, 0xFF, 0xD8, 0xFF);
            case "png" -> startsWith(bytes, 0, 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A);
            case "webp" -> startsWith(bytes, 0, 'R', 'I', 'F', 'F')
                    && startsWith(bytes, 8, 'W', 'E', 'B', 'P');
            case "mp3" -> startsWith(bytes, 0, 'I', 'D', '3')
                    || (bytes.length >= 2 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xE0) == 0xE0);
            case "m4a" -> startsWith(bytes, 4, 'f', 't', 'y', 'p')
                    && (startsWith(bytes, 8, 'M', '4', 'A') || containsAscii(bytes, "M4A"));
            case "aac" -> startsWith(bytes, 0, 0xFF, 0xF1) || startsWith(bytes, 0, 0xFF, 0xF9)
                    || startsWith(bytes, 0, 'A', 'D', 'I', 'F');
            case "mp4" -> startsWith(bytes, 4, 'f', 't', 'y', 'p');
            case "mov" -> startsWith(bytes, 4, 'f', 't', 'y', 'p')
                    && (startsWith(bytes, 8, 'q', 't') || containsAscii(bytes, "qt"));
            case "pdf" -> startsWith(bytes, 0, '%', 'P', 'D', 'F', '-');
            case "doc" -> startsWith(bytes, 0, 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1);
            case "docx" -> startsWith(bytes, 0, 0x50, 0x4B, 0x03, 0x04) && containsAscii(bytes, "word/");
            case "txt" -> isValidUtf8Text(bytes);
            case "zip" -> startsWith(bytes, 0, 0x50, 0x4B, 0x03, 0x04)
                    || startsWith(bytes, 0, 0x50, 0x4B, 0x05, 0x06)
                    || startsWith(bytes, 0, 0x50, 0x4B, 0x07, 0x08);
            default -> false;
        };
    }

    private static boolean startsWith(byte[] bytes, int offset, int... expected) {
        if (bytes == null || offset < 0 || bytes.length < offset + expected.length) {
            return false;
        }
        for (int i = 0; i < expected.length; i++) {
            if ((bytes[offset + i] & 0xFF) != (expected[i] & 0xFF)) {
                return false;
            }
        }
        return true;
    }

    private static boolean containsAscii(byte[] bytes, String token) {
        byte[] needle = token.getBytes(StandardCharsets.UTF_8);
        int limit = Math.min(bytes.length - needle.length, 4096);
        for (int i = 0; i <= limit; i++) {
            boolean hit = true;
            for (int j = 0; j < needle.length; j++) {
                if (bytes[i + j] != needle[j]) {
                    hit = false;
                    break;
                }
            }
            if (hit) {
                return true;
            }
        }
        return false;
    }

    private static boolean isValidUtf8Text(byte[] bytes) {
        if (bytes.length == 0) {
            return false;
        }
        if (startsWith(bytes, 0, 0xFF, 0xFE) || startsWith(bytes, 0, 0xFE, 0xFF)) {
            return false;
        }
        for (byte b : bytes) {
            int unsigned = b & 0xFF;
            if (unsigned == 0) {
                return false;
            }
            if (unsigned < 0x20 && unsigned != '\n' && unsigned != '\r' && unsigned != '\t' && unsigned != '\f') {
                return false;
            }
        }
        try {
            StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
                    .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
                    .decode(java.nio.ByteBuffer.wrap(bytes));
            return true;
        } catch (java.nio.charset.CharacterCodingException ex) {
            return false;
        }
    }

    private record FileTypeSpec(String canonicalMime, Set<String> acceptedMimes, FileKind kind, long maxBytes) {
    }

    private static Map<String, FileTypeSpec> buildTypeSpecs() {
        Map<String, FileTypeSpec> map = new HashMap<>();
        long image = FileKind.IMAGE.maxBytes();
        long audio = FileKind.AUDIO.maxBytes();
        long video = FileKind.VIDEO.maxBytes();
        long doc = FileKind.DOC.maxBytes();

        map.put("jpg", new FileTypeSpec("image/jpeg", Set.of("image/jpeg", "image/jpg"), FileKind.IMAGE, image));
        map.put("jpeg", new FileTypeSpec("image/jpeg", Set.of("image/jpeg", "image/jpg"), FileKind.IMAGE, image));
        map.put("png", new FileTypeSpec("image/png", Set.of("image/png"), FileKind.IMAGE, image));
        map.put("webp", new FileTypeSpec("image/webp", Set.of("image/webp"), FileKind.IMAGE, image));

        map.put("mp3", new FileTypeSpec("audio/mpeg", Set.of("audio/mpeg", "audio/mp3"), FileKind.AUDIO, audio));
        map.put("m4a", new FileTypeSpec("audio/mp4", Set.of("audio/mp4", "audio/x-m4a", "audio/m4a"), FileKind.AUDIO, audio));
        map.put("aac", new FileTypeSpec("audio/aac", Set.of("audio/aac", "audio/x-aac"), FileKind.AUDIO, audio));

        map.put("mp4", new FileTypeSpec("video/mp4", Set.of("video/mp4"), FileKind.VIDEO, video));
        map.put("mov", new FileTypeSpec("video/quicktime", Set.of("video/quicktime"), FileKind.VIDEO, video));

        map.put("pdf", new FileTypeSpec("application/pdf", Set.of("application/pdf"), FileKind.DOC, doc));
        map.put("doc", new FileTypeSpec("application/msword", Set.of("application/msword"), FileKind.DOC, doc));
        map.put("docx", new FileTypeSpec("application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                Set.of("application/vnd.openxmlformats-officedocument.wordprocessingml.document"), FileKind.DOC, doc));
        map.put("txt", new FileTypeSpec("text/plain", Set.of("text/plain"), FileKind.DOC, doc));
        map.put("zip", new FileTypeSpec("application/zip", Set.of("application/zip", "application/x-zip-compressed"), FileKind.DOC, doc));
        return map;
    }
}