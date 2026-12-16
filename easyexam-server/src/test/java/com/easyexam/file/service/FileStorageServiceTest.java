package com.easyexam.file.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.TransactionDefinition;

import com.easyexam.common.BusinessException;
import com.easyexam.file.dto.FileDeleteResponse;
import com.easyexam.file.dto.FileUploadResponse;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.mapper.AnswerAttachmentMapper;
import com.easyexam.file.mapper.FileObjectMapper;
import com.easyexam.file.storage.FileStorageException;
import com.easyexam.file.storage.FileStorageProvider;
import com.easyexam.file.storage.FileStorageUnavailableException;
import com.easyexam.file.support.TestFiles;
import com.easyexam.file.validation.FileValidationService;
import com.easyexam.file.validation.ValidatedFile;
import com.easyexam.security.LoginUser;

class FileStorageServiceTest {

    private static final String FILE_KEY = "f_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    private static final String STORED_PATH = "2026/12/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.txt";
    private static final LoginUser OWNER = new LoginUser(1L, "student01", "学生一", "STUDENT");
    private static final LoginUser OTHER_STUDENT = new LoginUser(3L, "student02", "学生二", "STUDENT");
    private static final LoginUser TEACHER = new LoginUser(9L, "teacher01", "教师一", "TEACHER");

    private FileValidationService validationService;
    private FileStorageProvider storageProvider;
    private FileObjectMapper fileObjectMapper;
    private AnswerAttachmentMapper answerAttachmentMapper;
    private PlatformTransactionManager transactionManager;
    private TransactionStatus transactionStatus;
    private FileStorageService service;

    @BeforeEach
    void setUp() {
        validationService = mock(FileValidationService.class);
        storageProvider = mock(FileStorageProvider.class);
        fileObjectMapper = mock(FileObjectMapper.class);
        answerAttachmentMapper = mock(AnswerAttachmentMapper.class);
        transactionManager = mock(PlatformTransactionManager.class);
        transactionStatus = mock(TransactionStatus.class);
        when(transactionManager.getTransaction(any(TransactionDefinition.class))).thenReturn(transactionStatus);
        when(storageProvider.providerName()).thenReturn("LOCAL");
        Clock clock = Clock.fixed(Instant.parse("2026-12-16T04:00:00Z"), ZoneId.of("Asia/Shanghai"));
        service = new FileStorageService(validationService, storageProvider, fileObjectMapper,
                answerAttachmentMapper, new OwnerFileAccessPolicy(), transactionManager, clock);
        loginAs(OWNER);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private static void loginAs(LoginUser user) {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken(user, null));
    }

    private static FileObject file(long id, long uploaderId, String status) {
        FileObject file = new FileObject();
        file.setId(id);
        file.setFileKey(FILE_KEY);
        file.setOriginalName("报告.txt");
        file.setStoredPath(STORED_PATH);
        file.setContentType("text/plain");
        file.setFileKind("DOC");
        file.setSizeBytes(5L);
        file.setSha256(TestFiles.sha256("hello".getBytes(StandardCharsets.UTF_8)));
        file.setUploaderId(uploaderId);
        file.setStatus(status);
        file.setStorageProvider("LOCAL");
        file.setCreatedAt(LocalDateTime.of(2026, 12, 16, 12, 0));
        file.setUpdatedAt(LocalDateTime.of(2026, 12, 16, 12, 0));
        return file;
    }

    // ---------- upload ----------

    @Test
    void uploadStoresObjectThenPersistsMetadataAndReturnsSafeView() {
        byte[] bytes = "hello".getBytes(StandardCharsets.UTF_8);
        ValidatedFile validated = TestFiles.validatedTxt("x", "报告.txt", bytes);
        MockMultipartFile multipart = TestFiles.multipart("报告.txt", "text/plain", bytes);
        when(validationService.validate(multipart, "DOC")).thenReturn(validated);
        List<FileObject> inserted = new ArrayList<>();
        when(fileObjectMapper.insert(any(FileObject.class))).thenAnswer(invocation -> {
            FileObject entity = invocation.getArgument(0);
            entity.setId(77L);
            inserted.add(entity);
            return 1;
        });

        FileUploadResponse response = service.upload(multipart, "DOC");

        ArgumentCaptor<String> storageKey = ArgumentCaptor.forClass(String.class);
        verify(storageProvider).store(storageKey.capture(), any(InputStream.class), eq(5L), eq("text/plain"));
        assertTrue(storageKey.getValue().matches("2026/12/[0-9a-f]{32}\\.txt"));
        assertTrue(response.fileKey().matches("^f_[0-9a-f]{32}$"));
        assertEquals(response.fileKey(), response.fileId());
        assertEquals("DOC", response.kind());
        assertEquals("报告.txt", response.originalName());
        assertEquals("text/plain", response.contentType());
        assertEquals(5L, response.sizeBytes());
        assertEquals(TestFiles.sha256(bytes), response.sha256());
        assertEquals("TEMP", response.status());
        assertEquals(LocalDateTime.of(2026, 12, 16, 12, 0), response.uploadedAt());
        assertEquals("/api/files/" + response.fileKey(), response.url());
        assertEquals(1, inserted.size());
        FileObject entity = inserted.get(0);
        assertEquals(response.fileKey(), entity.getFileKey());
        assertEquals(storageKey.getValue(), entity.getStoredPath());
        assertEquals("LOCAL", entity.getStorageProvider());
        assertEquals(1L, entity.getUploaderId());
        assertEquals("TEMP", entity.getStatus());
        assertEquals(5L, entity.getSizeBytes());
        assertEquals(bytes.length, validated.content().length);
    }

    @Test
    void uploadRequiresAuthentication() {
        SecurityContextHolder.clearContext();
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.upload(TestFiles.multipart("a.txt", "text/plain", TestFiles.txt()), null));
        assertEquals(401, ex.getCode());
        verify(storageProvider, never()).store(anyString(), any(), anyLong(), anyString());
    }

    @Test
    void uploadMapsStorageUnavailableTo503() {
        byte[] bytes = "hello".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile multipart = TestFiles.multipart("a.txt", "text/plain", bytes);
        when(validationService.validate(multipart, null)).thenReturn(TestFiles.validatedTxt("a.txt", "a.txt", bytes));
        org.mockito.Mockito.doThrow(new FileStorageUnavailableException("down"))
                .when(storageProvider).store(anyString(), any(), anyLong(), anyString());

        BusinessException ex = assertThrows(BusinessException.class, () -> service.upload(multipart, null));
        assertEquals(503, ex.getCode());
        verify(fileObjectMapper, never()).insert(any(FileObject.class));
    }

    @Test
    void uploadCompensatesStoredObjectWhenMetadataInsertFails() {
        byte[] bytes = "hello".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile multipart = TestFiles.multipart("a.txt", "text/plain", bytes);
        when(validationService.validate(multipart, null)).thenReturn(TestFiles.validatedTxt("a.txt", "a.txt", bytes));
        when(fileObjectMapper.insert(any(FileObject.class))).thenThrow(new RuntimeException("db down"));

        BusinessException ex = assertThrows(BusinessException.class, () -> service.upload(multipart, null));
        assertEquals(500, ex.getCode());

        ArgumentCaptor<String> storageKey = ArgumentCaptor.forClass(String.class);
        verify(storageProvider).store(storageKey.capture(), any(), anyLong(), anyString());
        verify(storageProvider).delete(storageKey.getValue());
    }

    @Test
    void uploadStillReturnsControlled500WhenCompensationAlsoFails() {
        byte[] bytes = "hello".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile multipart = TestFiles.multipart("a.txt", "text/plain", bytes);
        when(validationService.validate(multipart, null)).thenReturn(TestFiles.validatedTxt("a.txt", "a.txt", bytes));
        when(fileObjectMapper.insert(any(FileObject.class))).thenReturn(0);
        when(storageProvider.delete(anyString())).thenThrow(new FileStorageUnavailableException("down"));

        BusinessException ex = assertThrows(BusinessException.class, () -> service.upload(multipart, null));
        assertEquals(500, ex.getCode());
        verify(storageProvider).delete(anyString());
    }

    // ---------- download ----------

    @Test
    void ownerCanDownloadReadableTempFile() throws Exception {
        FileObject file = file(1L, OWNER.id(), "TEMP");
        when(fileObjectMapper.selectOne(any())).thenReturn(file);
        byte[] bytes = "hello".getBytes(StandardCharsets.UTF_8);
        when(storageProvider.open(STORED_PATH)).thenReturn(new ByteArrayInputStream(bytes));

        FileDownload download = service.download(FILE_KEY);

        assertEquals(FILE_KEY, download.file().getFileKey());
        assertEquals("hello", new String(download.content().readAllBytes(), StandardCharsets.UTF_8));
        download.content().close();
    }

    @Test
    void ownerCanDownloadBoundFile() {
        FileObject file = file(1L, OWNER.id(), "BOUND");
        when(fileObjectMapper.selectOne(any())).thenReturn(file);
        when(storageProvider.open(STORED_PATH)).thenReturn(new ByteArrayInputStream(new byte[]{1}));
        FileDownload download = service.download(FILE_KEY);
        assertNotNull(download.content());
    }

    @Test
    void otherStudentAndTeacherCannotDownloadOwnersFile() {
        FileObject file = file(1L, OWNER.id(), "TEMP");
        when(fileObjectMapper.selectOne(any())).thenReturn(file);

        loginAs(OTHER_STUDENT);
        BusinessException ex = assertThrows(BusinessException.class, () -> service.download(FILE_KEY));
        assertEquals(404, ex.getCode());

        loginAs(TEACHER);
        BusinessException exTeacher = assertThrows(BusinessException.class, () -> service.download(FILE_KEY));
        assertEquals(404, exTeacher.getCode());

        verify(storageProvider, never()).open(anyString());
    }

    @Test
    void deletedOrPendingFileCannotBeDownloaded() {
        when(fileObjectMapper.selectOne(any())).thenReturn(file(1L, OWNER.id(), "DELETED"));
        assertEquals(404, assertThrows(BusinessException.class, () -> service.download(FILE_KEY)).getCode());

        when(fileObjectMapper.selectOne(any())).thenReturn(file(1L, OWNER.id(), "PENDING_DELETE"));
        assertEquals(404, assertThrows(BusinessException.class, () -> service.download(FILE_KEY)).getCode());
        verify(storageProvider, never()).open(anyString());
    }

    @Test
    void missingMetadataOrMissingPhysicalObjectReturns404() {
        when(fileObjectMapper.selectOne(any())).thenReturn(null);
        assertEquals(404, assertThrows(BusinessException.class, () -> service.download(FILE_KEY)).getCode());

        FileObject file = file(1L, OWNER.id(), "TEMP");
        when(fileObjectMapper.selectOne(any())).thenReturn(file);
        when(storageProvider.open(STORED_PATH)).thenThrow(FileStorageException.notFound("gone"));
        BusinessException ex = assertThrows(BusinessException.class, () -> service.download(FILE_KEY));
        assertEquals(404, ex.getCode());
        assertTrue(ex.getMessage().contains("失效"));
    }

    @Test
    void downloadStorageUnavailableReturns503() {
        when(fileObjectMapper.selectOne(any())).thenReturn(file(1L, OWNER.id(), "TEMP"));
        when(storageProvider.open(STORED_PATH)).thenThrow(new FileStorageUnavailableException("down"));
        assertEquals(503, assertThrows(BusinessException.class, () -> service.download(FILE_KEY)).getCode());
    }

    @Test
    void invalidFileKeysAreRejectedBeforeQuery() {
        for (String bad : List.of("", " ", "../etc/passwd", "f_short", "x_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "f_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "f_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/../x")) {
            BusinessException ex = assertThrows(BusinessException.class, () -> service.download(bad), bad);
            assertEquals(400, ex.getCode(), bad);
        }
        verify(fileObjectMapper, never()).selectOne(any());
    }

    // ---------- delete ----------

    @Test
    void deleteMovesTempToPendingThenDeletedAfterStorageDelete() {
        FileObject file = file(1L, OWNER.id(), "TEMP");
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(file);
        when(answerAttachmentMapper.selectCount(any())).thenReturn(0L);
        when(storageProvider.delete(STORED_PATH)).thenReturn(true);
        List<String> statusesAtUpdate = new ArrayList<>();
        when(fileObjectMapper.updateById(any(FileObject.class))).thenAnswer(invocation -> {
            FileObject arg = invocation.getArgument(0);
            statusesAtUpdate.add(arg.getStatus());
            return 1;
        });

        FileDeleteResponse response = service.delete(FILE_KEY);

        assertEquals(FILE_KEY, response.fileKey());
        assertEquals(FILE_KEY, response.fileId());
        assertEquals("DELETED", response.status());
        assertEquals(List.of("PENDING_DELETE", "DELETED"), statusesAtUpdate);
        verify(fileObjectMapper, times(2)).selectByFileKeyForUpdate(FILE_KEY);
        verify(storageProvider, times(1)).delete(STORED_PATH);
        verify(transactionManager, times(2)).getTransaction(any(TransactionDefinition.class));
        verify(transactionManager, times(2)).commit(transactionStatus);
    }

    @Test
    void deleteIsIdempotentWhenAlreadyDeleted() {
        FileObject file = file(1L, OWNER.id(), "DELETED");
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(file);

        FileDeleteResponse response = service.delete(FILE_KEY);

        assertEquals("DELETED", response.status());
        verify(storageProvider, never()).delete(anyString());
        verify(fileObjectMapper, never()).updateById(any(FileObject.class));
        verify(transactionManager, times(1)).commit(transactionStatus);
    }

    @Test
    void deleteRetriesPendingDeleteAndConvergesWhenObjectAlreadyMissing() {
        FileObject file = file(1L, OWNER.id(), "PENDING_DELETE");
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(file);
        when(answerAttachmentMapper.selectCount(any())).thenReturn(0L);
        when(storageProvider.delete(STORED_PATH)).thenReturn(false);
        List<String> statusesAtUpdate = new ArrayList<>();
        when(fileObjectMapper.updateById(any(FileObject.class))).thenAnswer(invocation -> {
            statusesAtUpdate.add(((FileObject) invocation.getArgument(0)).getStatus());
            return 1;
        });

        FileDeleteResponse response = service.delete(FILE_KEY);

        assertEquals("DELETED", response.status());
        assertEquals(List.of("DELETED"), statusesAtUpdate);
        verify(storageProvider).delete(STORED_PATH);
    }

    @Test
    void deleteRejectsBoundMetadataWith409() {
        FileObject byStatus = file(1L, OWNER.id(), "BOUND");
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(byStatus);
        assertEquals(409, assertThrows(BusinessException.class, () -> service.delete(FILE_KEY)).getCode());

        FileObject byRecord = file(1L, OWNER.id(), "TEMP");
        byRecord.setBoundRecordId(500L);
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(byRecord);
        assertEquals(409, assertThrows(BusinessException.class, () -> service.delete(FILE_KEY)).getCode());

        FileObject byQuestion = file(1L, OWNER.id(), "TEMP");
        byQuestion.setBoundQuestionId(600L);
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(byQuestion);
        assertEquals(409, assertThrows(BusinessException.class, () -> service.delete(FILE_KEY)).getCode());

        verify(storageProvider, never()).delete(anyString());
        verify(fileObjectMapper, never()).updateById(any(FileObject.class));
    }

    @Test
    void deleteRejectsFileReferencedByAnswerAttachmentWith409() {
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(file(1L, OWNER.id(), "TEMP"));
        when(answerAttachmentMapper.selectCount(any())).thenReturn(1L);

        BusinessException ex = assertThrows(BusinessException.class, () -> service.delete(FILE_KEY));

        assertEquals(409, ex.getCode());
        assertTrue(ex.getMessage().contains("引用"));
        verify(storageProvider, never()).delete(anyString());
        verify(fileObjectMapper, never()).updateById(any(FileObject.class));
    }

    @Test
    void deleteNonOwnerReturns404AndDoesNotDelete() {
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(file(1L, OWNER.id(), "TEMP"));
        loginAs(OTHER_STUDENT);

        BusinessException ex = assertThrows(BusinessException.class, () -> service.delete(FILE_KEY));

        assertEquals(404, ex.getCode());
        verify(storageProvider, never()).delete(anyString());
        verify(fileObjectMapper, never()).updateById(any(FileObject.class));
    }

    @Test
    void deleteStorageFailureKeepsPendingDeleteForRetry() {
        FileObject file = file(1L, OWNER.id(), "TEMP");
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(file);
        when(answerAttachmentMapper.selectCount(any())).thenReturn(0L);
        when(storageProvider.delete(STORED_PATH)).thenThrow(new FileStorageUnavailableException("down"));
        List<String> statusesAtUpdate = new ArrayList<>();
        when(fileObjectMapper.updateById(any(FileObject.class))).thenAnswer(invocation -> {
            statusesAtUpdate.add(((FileObject) invocation.getArgument(0)).getStatus());
            return 1;
        });

        BusinessException ex = assertThrows(BusinessException.class, () -> service.delete(FILE_KEY));

        assertEquals(503, ex.getCode());
        assertEquals(List.of("PENDING_DELETE"), statusesAtUpdate);
        verify(fileObjectMapper, times(1)).selectByFileKeyForUpdate(FILE_KEY);
        verify(transactionManager, times(1)).getTransaction(any(TransactionDefinition.class));
        verify(transactionManager, times(1)).commit(transactionStatus);
    }

    @Test
    void deleteMetadataFinalizeFailureReturns503AfterStorageDelete() {
        FileObject file = file(1L, OWNER.id(), "TEMP");
        when(fileObjectMapper.selectByFileKeyForUpdate(FILE_KEY)).thenReturn(file);
        when(answerAttachmentMapper.selectCount(any())).thenReturn(0L);
        when(storageProvider.delete(STORED_PATH)).thenReturn(true);
        List<String> statusesAtUpdate = new ArrayList<>();
        when(fileObjectMapper.updateById(any(FileObject.class))).thenAnswer(invocation -> {
            FileObject arg = invocation.getArgument(0);
            statusesAtUpdate.add(arg.getStatus());
            if (statusesAtUpdate.size() == 2) {
                throw new RuntimeException("db down");
            }
            return 1;
        });

        BusinessException ex = assertThrows(BusinessException.class, () -> service.delete(FILE_KEY));

        assertEquals(503, ex.getCode());
        assertTrue(ex.getMessage().contains("状态更新失败"));
        assertEquals(List.of("PENDING_DELETE", "DELETED"), statusesAtUpdate);
        verify(storageProvider).delete(STORED_PATH);
        verify(transactionManager, times(1)).rollback(transactionStatus);
    }

    @Test
    void deleteInvalidKeyReturns400BeforeTransaction() {
        assertEquals(400, assertThrows(BusinessException.class, () -> service.delete("../x")).getCode());
        verify(transactionManager, never()).getTransaction(any(TransactionDefinition.class));
    }
}