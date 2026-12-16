package com.easyexam.file.validation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.util.unit.DataSize;
import org.springframework.web.multipart.MultipartFile;

import com.easyexam.common.BusinessException;
import com.easyexam.file.config.FileStorageProperties;
import com.easyexam.file.support.TestFiles;
import com.easyexam.file.storage.FileKind;

class FileValidationServiceTest {

    private final FileValidationService service = new FileValidationService(new FileStorageProperties());

    @Test
    void acceptsAllWhitelistedTypesWithMatchingMagicAndMime() {
        for (String ext : List.of("jpg", "jpeg", "png", "webp", "mp3", "m4a", "aac", "mp4", "mov",
                "pdf", "doc", "docx", "txt", "zip")) {
            byte[] bytes = TestFiles.sample(ext);
            ValidatedFile result = service.validate(
                    TestFiles.multipart("sample." + ext, TestFiles.mime(ext), bytes), null);
            assertEquals(TestFiles.kind(ext), result.kind(), ext);
            assertEquals(TestFiles.mime(ext), result.contentType(), ext);
            assertEquals(bytes.length, result.sizeBytes(), ext);
            assertEquals(TestFiles.sha256(bytes), result.sha256(), ext);
            assertEquals("sample." + ext, result.originalName(), ext);
            assertEquals(ext, result.extension(), ext);
        }
    }

    @Test
    void acceptsBlankMimeAndOctetStreamAsDeclaredContentType() {
        byte[] bytes = TestFiles.txt();
        ValidatedFile blank = service.validate(TestFiles.multipart("a.txt", "", bytes), null);
        assertEquals("text/plain", blank.contentType());
        ValidatedFile octet = service.validate(TestFiles.multipart("a.txt", "application/octet-stream", bytes), null);
        assertEquals(FileKind.DOC, octet.kind());
        ValidatedFile withParams = service.validate(TestFiles.multipart("a.txt", "text/plain; charset=UTF-8", bytes), null);
        assertEquals("text/plain", withParams.contentType());
    }

    @Test
    void rejectsEmptyAndNullFile() {
        assertCode(400, () -> service.validate(null, null));
        assertCode(400, () -> service.validate(
                new MockMultipartFile("file", "a.txt", "text/plain", new byte[0]), null));
    }

    @Test
    void rejectsUnsupportedExtensionBeforeReadingBytes() {
        MultipartFile exe = TestFiles.stubFile("virus.exe", "application/octet-stream", 10);
        assertCode(400, () -> service.validate(exe, null));
        MultipartFile noExt = TestFiles.stubFile("README", "text/plain", 10);
        assertCode(400, () -> service.validate(noExt, null));
    }

    @Test
    void rejectsSpoofedExtensionByMagic() {
        MockMultipartFile disguised = TestFiles.multipart("fake.jpg", "image/jpeg",
                TestFiles.txt());
        BusinessException ex = assertCode(400, () -> service.validate(disguised, null));
        assertTrue(ex.getMessage().contains("扩展名不匹配"));

        MockMultipartFile pdfAsPng = TestFiles.multipart("fake.png", "image/png", TestFiles.pdf());
        BusinessException ex2 = assertCode(400, () -> service.validate(pdfAsPng, null));
        assertTrue(ex2.getMessage().contains("扩展名不匹配"));

        MockMultipartFile htmlAsTxt = TestFiles.multipart("x.txt", "text/plain",
                "<html><body>x</body></html>".getBytes(StandardCharsets.UTF_8));
        assertEquals(FileKind.DOC, service.validate(htmlAsTxt, null).kind());
        MockMultipartFile binaryAsTxt = TestFiles.multipart("x.txt", "text/plain",
                new byte[]{0x00, 0x01, 0x02, 0x7F});
        assertCode(400, () -> service.validate(binaryAsTxt, null));
    }

    @Test
    void rejectsMimeMismatch() {
        MockMultipartFile pngAsJpegMime = TestFiles.multipart("a.png", "image/jpeg", TestFiles.png());
        BusinessException ex = assertCode(400, () -> service.validate(pngAsJpegMime, null));
        assertTrue(ex.getMessage().contains("MIME"));

        MockMultipartFile pdfAsVideo = TestFiles.multipart("a.pdf", "video/mp4", TestFiles.pdf());
        assertCode(400, () -> service.validate(pdfAsVideo, null));
    }

    @Test
    void rejectsKindHintMismatchAndUnknownKind() {
        MockMultipartFile png = TestFiles.multipart("a.png", "image/png", TestFiles.png());
        assertEquals(FileKind.IMAGE, service.validate(png, "IMAGE").kind());
        assertEquals(FileKind.IMAGE, service.validate(png, "image").kind());
        assertCode(400, () -> service.validate(png, "VIDEO"));
        assertCode(400, () -> service.validate(png, "UNKNOWN"));
    }

    @Test
    void enforcesPerKindSizeLimitsWith413() {
        MultipartFile imageOver = TestFiles.stubFile("a.jpg", "image/jpeg", FileKind.IMAGE.maxBytes() + 1);
        assertCode(413, () -> service.validate(imageOver, null));

        MultipartFile audioOver = TestFiles.stubFile("a.mp3", "audio/mpeg", FileKind.AUDIO.maxBytes() + 1);
        assertCode(413, () -> service.validate(audioOver, null));

        MultipartFile videoOver = TestFiles.stubFile("a.mp4", "video/mp4", FileKind.VIDEO.maxBytes() + 1);
        assertCode(413, () -> service.validate(videoOver, null));

        MultipartFile docOver = TestFiles.stubFile("a.pdf", "application/pdf", FileKind.DOC.maxBytes() + 1);
        assertCode(413, () -> service.validate(docOver, null));

        // 边界值：未超限则进入读取字节阶段（stub 读字节抛 unsupported，说明大小检查已通过）
        MultipartFile imageExact = TestFiles.stubFile("a.jpg", "image/jpeg", FileKind.IMAGE.maxBytes());
        assertThrows(UnsupportedOperationException.class, () -> service.validate(imageExact, null));
    }

    @Test
    void enforcesConfiguredGlobalMaxSize() {
        FileStorageProperties props = new FileStorageProperties();
        props.setMaxSize(DataSize.ofBytes(10));
        FileValidationService smallLimit = new FileValidationService(props);
        byte[] eleven = "12345678901".getBytes(StandardCharsets.UTF_8);
        assertCode(413, () -> smallLimit.validate(TestFiles.multipart("a.txt", "text/plain", eleven), null));
        assertEquals(10, smallLimit.validate(
                TestFiles.multipart("a.txt", "text/plain", "1234567890".getBytes(StandardCharsets.UTF_8)), null).sizeBytes());
    }

    @Test
    void rejectsInvalidConfiguration() {
        FileStorageProperties props = new FileStorageProperties();
        props.setAllowedTypes(List.of("exe"));
        assertThrows(IllegalStateException.class, () -> new FileValidationService(props));
        FileStorageProperties empty = new FileStorageProperties();
        empty.setAllowedTypes(List.of());
        assertThrows(IllegalStateException.class, () -> new FileValidationService(empty));
    }

    @Test
    void sanitizesOriginalFilenameAgainstTraversalControlCharsAndQuotes() {
        String cleaned = service.sanitizeFilename("../../etc/成绩\"<1>\u0000\r\n.txt");
        assertEquals("成绩1.txt", cleaned);
        assertEquals("passwd", service.sanitizeFilename("C:\\Windows\\System32\\passwd"));
        assertEquals("file", service.sanitizeFilename("   "));
        assertEquals("file", service.sanitizeFilename(".."));
        assertEquals("file", service.sanitizeFilename(null));

        String longName = "a".repeat(300) + ".txt";
        String shortened = service.sanitizeFilename(longName);
        assertTrue(shortened.length() <= 180);
        assertTrue(shortened.endsWith(".txt"));
    }

    @Test
    void computesLowercaseSha256() {
        byte[] bytes = "hello".getBytes(StandardCharsets.UTF_8);
        ValidatedFile result = service.validate(TestFiles.multipart("hello.txt", "text/plain", bytes), "DOC");
        assertEquals("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824", result.sha256());
    }

    private static BusinessException assertCode(int expected, org.junit.jupiter.api.function.Executable executable) {
        BusinessException ex = assertThrows(BusinessException.class, executable);
        assertEquals(expected, ex.getCode());
        return ex;
    }
}