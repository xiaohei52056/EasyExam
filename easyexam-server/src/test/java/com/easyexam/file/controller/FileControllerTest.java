package com.easyexam.file.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

import com.easyexam.common.ApiResponse;
import com.easyexam.common.BusinessException;
import com.easyexam.common.GlobalExceptionHandler;
import com.easyexam.file.dto.FileDeleteResponse;
import com.easyexam.file.dto.FileUploadResponse;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.service.FileDownload;
import com.easyexam.file.service.FileStorageService;
import com.easyexam.file.support.TestFiles;

class FileControllerTest {

    private static final String FILE_KEY = "f_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    private FileStorageService service;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        service = mock(FileStorageService.class);
        mockMvc = MockMvcBuilders.standaloneSetup(new FileController(service))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void uploadReturnsUnifiedResponseWithSafeFields() throws Exception {
        FileUploadResponse response = new FileUploadResponse(FILE_KEY, FILE_KEY, "IMAGE", "照片.png",
                "image/png", TestFiles.png().length, TestFiles.sha256(TestFiles.png()), "TEMP",
                LocalDateTime.of(2026, 12, 16, 12, 0), "/api/files/" + FILE_KEY);
        when(service.upload(any(MultipartFile.class), eq("IMAGE"))).thenReturn(response);
        MockMultipartFile part = TestFiles.multipart("照片.png", "image/png", TestFiles.png());

        mockMvc.perform(multipart("/api/files").file(part).param("kind", "IMAGE"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.fileId").value(FILE_KEY))
                .andExpect(jsonPath("$.data.fileKey").value(FILE_KEY))
                .andExpect(jsonPath("$.data.kind").value("IMAGE"))
                .andExpect(jsonPath("$.data.originalName").value("照片.png"))
                .andExpect(jsonPath("$.data.contentType").value("image/png"))
                .andExpect(jsonPath("$.data.sizeBytes").value(TestFiles.png().length))
                .andExpect(jsonPath("$.data.sha256").value(TestFiles.sha256(TestFiles.png())))
                .andExpect(jsonPath("$.data.status").value("TEMP"))
                .andExpect(jsonPath("$.data.uploadedAt").exists())
                .andExpect(jsonPath("$.data.url").value("/api/files/" + FILE_KEY))
                .andExpect(jsonPath("$.data.storedPath").doesNotExist())
                .andExpect(jsonPath("$.data.storageProvider").doesNotExist());
        verify(service).upload(any(MultipartFile.class), eq("IMAGE"));
    }

    @Test
    void uploadWithoutKindParamWorks() throws Exception {
        FileUploadResponse response = new FileUploadResponse(FILE_KEY, FILE_KEY, "DOC", "a.txt", "text/plain", 5,
                TestFiles.sha256("hello".getBytes(StandardCharsets.UTF_8)), "TEMP",
                LocalDateTime.of(2026, 12, 16, 12, 0), "/api/files/" + FILE_KEY);
        when(service.upload(any(MultipartFile.class), isNull())).thenReturn(response);
        MockMultipartFile part = TestFiles.multipart("a.txt", "text/plain", "hello".getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/files").file(part))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.kind").value("DOC"));
    }

    @Test
    void uploadMissingFilePartReturns400() throws Exception {
        mockMvc.perform(multipart("/api/files"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test
    void uploadValidationBusinessErrorsMapToStatusAndCode() throws Exception {
        MockMultipartFile part = TestFiles.multipart("a.txt", "text/plain", "hello".getBytes(StandardCharsets.UTF_8));
        doThrow(new BusinessException(413, "文件大小超过允许上限"))
                .when(service).upload(any(MultipartFile.class), any());
        mockMvc.perform(multipart("/api/files").file(part))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.code").value(413))
                .andExpect(jsonPath("$.message").value("文件大小超过允许上限"));

        doThrow(new BusinessException(400, "不支持的文件类型"))
                .when(service).upload(any(MultipartFile.class), any());
        mockMvc.perform(multipart("/api/files").file(part))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400));
    }

    @Test
    void downloadReturnsControlledAttachmentHeadersAndBytes() throws Exception {
        FileObject file = new FileObject();
        file.setFileKey(FILE_KEY);
        file.setOriginalName("成绩 单(1).pdf");
        file.setContentType("application/pdf");
        file.setSizeBytes(10L);
        byte[] bytes = "%PDF-1.4\n".getBytes(StandardCharsets.US_ASCII);
        when(service.download(FILE_KEY)).thenReturn(new FileDownload(file, new ByteArrayInputStream(bytes)));

        mockMvc.perform(get("/api/files/" + FILE_KEY))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(content().bytes(bytes))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("attachment;")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("filename*=UTF-8''")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, not(containsString("\r"))))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, not(containsString("\n"))))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("private")));
    }

    @Test
    void downloadErrorsMapToControlledResponses() throws Exception {
        doThrow(new BusinessException(404, "文件不存在或无权访问"))
                .when(service).download(FILE_KEY);
        mockMvc.perform(get("/api/files/" + FILE_KEY))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(404))
                .andExpect(jsonPath("$.message").value("文件不存在或无权访问"));

        doThrow(new BusinessException(503, "文件存储服务暂时不可用"))
                .when(service).download(FILE_KEY);
        mockMvc.perform(get("/api/files/" + FILE_KEY))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value(503));
    }

    @Test
    void deleteReturnsUnifiedResponseAndMapsConflict() throws Exception {
        when(service.delete(FILE_KEY)).thenReturn(new FileDeleteResponse(FILE_KEY, FILE_KEY, "DELETED"));
        mockMvc.perform(delete("/api/files/" + FILE_KEY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.fileId").value(FILE_KEY))
                .andExpect(jsonPath("$.data.fileKey").value(FILE_KEY))
                .andExpect(jsonPath("$.data.status").value("DELETED"));

        doThrow(new BusinessException(409, "文件已被作答记录引用，不能删除"))
                .when(service).delete(FILE_KEY);
        mockMvc.perform(delete("/api/files/" + FILE_KEY))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(409))
                .andExpect(jsonPath("$.message").value("文件已被作答记录引用，不能删除"));
    }

    @Test
    void dispositionHelperNeverEmitsCrlfOrUnsafeFallback() {
        String header = FileController.attachmentDisposition("a\r\nX-Injected: 1.txt");
        assertTrue(header.startsWith("attachment; filename=\""));
        assertTrue(header.contains("filename*=UTF-8''"));
        assertFalse(header.contains("\r"));
        assertFalse(header.contains("\n"));

        String chinese = FileController.attachmentDisposition("考易通 报告.pdf");
        assertTrue(chinese.contains("filename=\"__ _ .pdf\"") || chinese.contains("filename=\""));
        assertTrue(chinese.contains("filename*=UTF-8''%E8%80%83"));
    }

    @Test
    void multipartAndSizeExceptionsAreMappedGlobally() {
        GlobalExceptionHandler handler = new GlobalExceptionHandler();
        ResponseEntity<ApiResponse<Void>> tooLarge = handler.handleMaxUploadSize(new MaxUploadSizeExceededException(25L * 1024 * 1024));
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, tooLarge.getStatusCode());
        assertEquals(413, tooLarge.getBody().code());
        assertEquals("文件大小超过允许上限", tooLarge.getBody().message());

        ResponseEntity<ApiResponse<Void>> missing = handler.handleMissingPart(new MissingServletRequestPartException("file"));
        assertEquals(HttpStatus.BAD_REQUEST, missing.getStatusCode());
        assertEquals(400, missing.getBody().code());
        assertEquals("缺少上传文件", missing.getBody().message());

        ResponseEntity<ApiResponse<Void>> badMultipart = handler.handleMultipart(new MultipartException("bad"));
        assertEquals(HttpStatus.BAD_REQUEST, badMultipart.getStatusCode());
        assertEquals(400, badMultipart.getBody().code());
    }
}