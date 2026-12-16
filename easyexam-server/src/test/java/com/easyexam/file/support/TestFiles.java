package com.easyexam.file.support;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import com.easyexam.file.storage.FileKind;
import com.easyexam.file.validation.ValidatedFile;

public final class TestFiles {

    private TestFiles() {
    }

    public static byte[] jpg() {
        return new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00, 0x01};
    }

    public static byte[] png() {
        return new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 'I', 'H', 'D', 'R'};
    }

    public static byte[] webp() {
        byte[] bytes = new byte[16];
        System.arraycopy("RIFF".getBytes(StandardCharsets.US_ASCII), 0, bytes, 0, 4);
        System.arraycopy("WEBP".getBytes(StandardCharsets.US_ASCII), 0, bytes, 8, 4);
        System.arraycopy("VP8 ".getBytes(StandardCharsets.US_ASCII), 0, bytes, 12, 4);
        return bytes;
    }

    public static byte[] mp3() {
        return "ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0000".getBytes(StandardCharsets.ISO_8859_1);
    }

    public static byte[] m4a() {
        return ftyp("M4A ", "isom");
    }

    public static byte[] aac() {
        return new byte[]{(byte) 0xFF, (byte) 0xF1, 0x50, (byte) 0x80, 0x02, 0x1F, (byte) 0xFC};
    }

    public static byte[] mp4() {
        return ftyp("isom", "isom");
    }

    public static byte[] mov() {
        return ftyp("qt  ", "qt  ");
    }

    public static byte[] pdf() {
        return "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF".getBytes(StandardCharsets.US_ASCII);
    }

    public static byte[] doc() {
        return new byte[]{(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1,
                0x00, 0x00, 0x00, 0x00};
    }

    public static byte[] docx() {
        byte[] prefix = new byte[]{0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00};
        byte[] marker = "word/document.xml".getBytes(StandardCharsets.US_ASCII);
        byte[] bytes = new byte[prefix.length + marker.length];
        System.arraycopy(prefix, 0, bytes, 0, prefix.length);
        System.arraycopy(marker, 0, bytes, prefix.length, marker.length);
        return bytes;
    }

    public static byte[] txt() {
        return "hello easyexam 中文内容\n".getBytes(StandardCharsets.UTF_8);
    }

    public static byte[] zip() {
        return new byte[]{0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00};
    }

    private static byte[] ftyp(String brand, String compatible) {
        byte[] bytes = new byte[20];
        bytes[3] = 0x14;
        System.arraycopy("ftyp".getBytes(StandardCharsets.US_ASCII), 0, bytes, 4, 4);
        System.arraycopy(brand.getBytes(StandardCharsets.US_ASCII), 0, bytes, 8, 4);
        System.arraycopy(compatible.getBytes(StandardCharsets.US_ASCII), 0, bytes, 16, 4);
        return bytes;
    }

    public static byte[] sample(String extension) {
        return switch (extension) {
            case "jpg", "jpeg" -> jpg();
            case "png" -> png();
            case "webp" -> webp();
            case "mp3" -> mp3();
            case "m4a" -> m4a();
            case "aac" -> aac();
            case "mp4" -> mp4();
            case "mov" -> mov();
            case "pdf" -> pdf();
            case "doc" -> doc();
            case "docx" -> docx();
            case "txt" -> txt();
            case "zip" -> zip();
            default -> throw new IllegalArgumentException(extension);
        };
    }

    public static String mime(String extension) {
        return switch (extension) {
            case "jpg", "jpeg" -> "image/jpeg";
            case "png" -> "image/png";
            case "webp" -> "image/webp";
            case "mp3" -> "audio/mpeg";
            case "m4a" -> "audio/mp4";
            case "aac" -> "audio/aac";
            case "mp4" -> "video/mp4";
            case "mov" -> "video/quicktime";
            case "pdf" -> "application/pdf";
            case "doc" -> "application/msword";
            case "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case "txt" -> "text/plain";
            case "zip" -> "application/zip";
            default -> "application/octet-stream";
        };
    }

    public static FileKind kind(String extension) {
        return switch (extension) {
            case "jpg", "jpeg", "png", "webp" -> FileKind.IMAGE;
            case "mp3", "m4a", "aac" -> FileKind.AUDIO;
            case "mp4", "mov" -> FileKind.VIDEO;
            default -> FileKind.DOC;
        };
    }

    public static MockMultipartFile multipart(String filename, String contentType, byte[] content) {
        return new MockMultipartFile("file", filename, contentType, content);
    }

    public static ValidatedFile validatedTxt(String filename, String originalName, byte[] bytes) {
        return new ValidatedFile(bytes, originalName, "txt", FileKind.DOC, "text/plain",
                bytes.length, sha256(bytes));
    }

    public static MultipartFile stubFile(String originalFilename, String contentType, long size) {
        return new MultipartFile() {
            @Override
            public String getName() {
                return "file";
            }

            @Override
            public String getOriginalFilename() {
                return originalFilename;
            }

            @Override
            public String getContentType() {
                return contentType;
            }

            @Override
            public boolean isEmpty() {
                return size <= 0;
            }

            @Override
            public long getSize() {
                return size;
            }

            @Override
            public byte[] getBytes() {
                throw new UnsupportedOperationException("stub should be rejected before reading bytes");
            }

            @Override
            public InputStream getInputStream() {
                throw new UnsupportedOperationException("stub should be rejected before reading bytes");
            }

            @Override
            public void transferTo(File dest) throws IOException {
                throw new UnsupportedOperationException("stub should be rejected before reading bytes");
            }
        };
    }

    public static byte[] streamBytes(InputStream in) throws IOException {
        try (in) {
            return in.readAllBytes();
        }
    }

    public static byte[] inputBytes(byte[] bytes) {
        return new ByteArrayInputStream(bytes).readAllBytes();
    }

    public static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }
}