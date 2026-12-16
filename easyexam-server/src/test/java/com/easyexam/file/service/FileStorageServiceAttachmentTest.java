package com.easyexam.file.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;

import com.easyexam.common.BusinessException;
import com.easyexam.file.entity.AnswerAttachment;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.mapper.AnswerAttachmentMapper;
import com.easyexam.file.mapper.FileObjectMapper;
import com.easyexam.file.storage.FileStorageProvider;
import com.easyexam.file.validation.FileValidationService;
import com.easyexam.security.LoginUser;

/**
 * A2-PRE-1：MEDIA 附件绑定基础能力测试（归属、状态、幂等、替换、解绑、删除保护）。
 */
class FileStorageServiceAttachmentTest {

    private static final String KEY_A = "f_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    private static final String KEY_B = "f_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    private static final LoginUser OWNER = new LoginUser(2L, "student01", "学生一", "STUDENT");
    private static final LoginUser OTHER = new LoginUser(3L, "student02", "学生二", "STUDENT");
    private static final LoginUser TEACHER = new LoginUser(9L, "teacher01", "教师一", "TEACHER");
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 16, 12, 0);

    private FileValidationService validationService;
    private FileStorageProvider storageProvider;
    private FileObjectMapper fileObjectMapper;
    private AnswerAttachmentMapper answerAttachmentMapper;
    private PlatformTransactionManager transactionManager;
    private FileStorageService service;

    @BeforeEach
    void setUp() {
        validationService = mock(FileValidationService.class);
        storageProvider = mock(FileStorageProvider.class);
        fileObjectMapper = mock(FileObjectMapper.class);
        answerAttachmentMapper = mock(AnswerAttachmentMapper.class);
        transactionManager = mock(PlatformTransactionManager.class);
        TransactionStatus transactionStatus = mock(TransactionStatus.class);
        when(transactionManager.getTransaction(any(TransactionDefinition.class))).thenReturn(transactionStatus);
        when(storageProvider.providerName()).thenReturn("LOCAL");
        when(answerAttachmentMapper.selectCount(any())).thenReturn(0L);
        when(answerAttachmentMapper.insert(any(AnswerAttachment.class))).thenReturn(1);
        when(answerAttachmentMapper.updateById(any(AnswerAttachment.class))).thenReturn(1);
        when(fileObjectMapper.updateById(any(FileObject.class))).thenReturn(1);
        when(fileObjectMapper.update(any(), any())).thenReturn(1);
        when(fileObjectMapper.releaseBindingToTemp(any(), any())).thenReturn(1);
        service = new FileStorageService(validationService, storageProvider, fileObjectMapper,
                answerAttachmentMapper, new OwnerFileAccessPolicy(), transactionManager,
                Clock.fixed(Instant.parse("2026-12-16T04:00:00Z"), ZoneId.of("Asia/Shanghai")));
        loginAs(OWNER);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private static void loginAs(LoginUser user) {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken(user, null));
    }

    private FileObject file(long id, String key, String status, long uploaderId) {
        FileObject file = new FileObject();
        file.setId(id);
        file.setFileKey(key);
        file.setOriginalName("shot.png");
        file.setStoredPath("2026/12/secret.png");
        file.setContentType("image/png");
        file.setFileKind("IMAGE");
        file.setSizeBytes(1024L);
        file.setUploaderId(uploaderId);
        file.setStatus(status);
        file.setStorageProvider("LOCAL");
        return file;
    }

    private AnswerAttachment attachment(long id, long answerId, long examRecordId, long questionId, long fileId) {
        AnswerAttachment attachment = new AnswerAttachment();
        attachment.setId(id);
        attachment.setAnswerRecordId(answerId);
        attachment.setExamRecordId(examRecordId);
        attachment.setQuestionId(questionId);
        attachment.setFileId(fileId);
        attachment.setSortOrder(0);
        return attachment;
    }

    @Test
    void lockOwnedTempFileSucceedsForOwnUnboundTempFile() {
        FileObject temp = file(10L, KEY_A, "TEMP", OWNER.id());
        when(fileObjectMapper.selectByFileKeyForUpdate(KEY_A)).thenReturn(temp);

        FileObject locked = service.lockOwnedTempFileForBinding(KEY_A, OWNER.id());

        assertEquals(10L, locked.getId());
        assertEquals(KEY_A, locked.getFileKey());
    }

    @Test
    void lockRejectsInvalidKeyAndOtherUsersFileWith404() {
        BusinessException badKey = assertThrows(BusinessException.class,
                () -> service.lockOwnedTempFileForBinding("../secret", OWNER.id()));
        assertEquals(400, badKey.getStatus().value());

        when(fileObjectMapper.selectByFileKeyForUpdate(KEY_A)).thenReturn(file(10L, KEY_A, "TEMP", OTHER.id()));
        BusinessException other = assertThrows(BusinessException.class,
                () -> service.lockOwnedTempFileForBinding(KEY_A, OWNER.id()));
        assertEquals(404, other.getStatus().value());
        assertTrue(other.getMessage().contains("无权"));
        // 不泄露存在性：不存在与属于他人返回同一错误。
        when(fileObjectMapper.selectByFileKeyForUpdate(KEY_A)).thenReturn(null);
        BusinessException missing = assertThrows(BusinessException.class,
                () -> service.lockOwnedTempFileForBinding(KEY_A, OWNER.id()));
        assertEquals(404, missing.getStatus().value());
        assertEquals(other.getMessage(), missing.getMessage());
    }

    @Test
    void lockRejectsDeletedPendingBoundAndReferencedFiles() {
        for (String status : List.of("DELETED", "PENDING_DELETE")) {
            when(fileObjectMapper.selectByFileKeyForUpdate(KEY_A))
                    .thenReturn(file(10L, KEY_A, status, OWNER.id()));
            BusinessException ex = assertThrows(BusinessException.class,
                    () -> service.lockOwnedTempFileForBinding(KEY_A, OWNER.id()));
            assertEquals(409, ex.getStatus().value());
            assertTrue(ex.getMessage().contains("已删除"));
        }

        FileObject bound = file(10L, KEY_A, "BOUND", OWNER.id());
        bound.setBoundRecordId(900L);
        when(fileObjectMapper.selectByFileKeyForUpdate(KEY_A)).thenReturn(bound);
        BusinessException boundEx = assertThrows(BusinessException.class,
                () -> service.lockOwnedTempFileForBinding(KEY_A, OWNER.id()));
        assertEquals(409, boundEx.getStatus().value());
        assertTrue(boundEx.getMessage().contains("已绑定"));

        when(fileObjectMapper.selectByFileKeyForUpdate(KEY_A)).thenReturn(file(10L, KEY_A, "TEMP", OWNER.id()));
        when(answerAttachmentMapper.selectCount(any())).thenReturn(1L);
        BusinessException referenced = assertThrows(BusinessException.class,
                () -> service.lockOwnedTempFileForBinding(KEY_A, OWNER.id()));
        assertEquals(409, referenced.getStatus().value());
        assertTrue(referenced.getMessage().contains("已绑定"));
    }

    @Test
    void syncBindsNewTempFileAndMarksItBound() {
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of());
        FileObject temp = file(10L, KEY_A, "TEMP", OWNER.id());

        service.syncAnswerAttachments(500L, 900L, 6L, List.of(temp), NOW);

        ArgumentCaptor<AnswerAttachment> captor = ArgumentCaptor.forClass(AnswerAttachment.class);
        verify(answerAttachmentMapper).insert(captor.capture());
        AnswerAttachment inserted = captor.getValue();
        assertEquals(500L, inserted.getAnswerRecordId());
        assertEquals(900L, inserted.getExamRecordId());
        assertEquals(6L, inserted.getQuestionId());
        assertEquals(10L, inserted.getFileId());
        assertEquals(0, inserted.getSortOrder());
        assertEquals("BOUND", temp.getStatus());
        assertEquals(900L, temp.getBoundRecordId());
        assertEquals(6L, temp.getBoundQuestionId());
        verify(fileObjectMapper).updateById(temp);
    }

    @Test
    void syncIsIdempotentForExistingAttachmentsAndOnlyUpdatesOrder() {
        FileObject boundFile = file(10L, KEY_A, "BOUND", OWNER.id());
        boundFile.setBoundRecordId(900L);
        boundFile.setBoundQuestionId(6L);
        AnswerAttachment existing = attachment(70L, 500L, 900L, 6L, 10L);
        existing.setSortOrder(3);
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of(existing));
        when(fileObjectMapper.selectBatchIds(any())).thenReturn(List.of(boundFile));

        service.syncAnswerAttachments(500L, 900L, 6L, List.of(boundFile), NOW);

        verify(answerAttachmentMapper, never()).insert(any(AnswerAttachment.class));
        verify(answerAttachmentMapper, never()).deleteById(70L);
        verify(answerAttachmentMapper).updateById(existing);
        assertEquals(0, existing.getSortOrder());
        verify(fileObjectMapper, never()).updateById(any(FileObject.class));
        assertEquals("BOUND", boundFile.getStatus());
    }

    @Test
    void syncReplacementReleasesOldAttachmentWithoutTouchingOtherQuestions() {
        FileObject oldFile = file(10L, KEY_A, "BOUND", OWNER.id());
        oldFile.setBoundRecordId(900L);
        oldFile.setBoundQuestionId(6L);
        AnswerAttachment oldAttachment = attachment(70L, 500L, 900L, 6L, 10L);
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of(oldAttachment));
        when(fileObjectMapper.selectBatchIds(any())).thenReturn(List.of(oldFile));
        FileObject newFile = file(20L, KEY_B, "TEMP", OWNER.id());

        service.syncAnswerAttachments(500L, 900L, 6L, List.of(newFile), NOW);

        verify(answerAttachmentMapper).deleteById(70L);
        assertEquals("TEMP", oldFile.getStatus());
        assertNull(oldFile.getBoundRecordId());
        assertNull(oldFile.getBoundQuestionId());
        ArgumentCaptor<AnswerAttachment> captor = ArgumentCaptor.forClass(AnswerAttachment.class);
        verify(answerAttachmentMapper).insert(captor.capture());
        assertEquals(20L, captor.getValue().getFileId());
        assertEquals("BOUND", newFile.getStatus());
        assertEquals(900L, newFile.getBoundRecordId());
        assertEquals(6L, newFile.getBoundQuestionId());
    }

    @Test
    void syncRejectsFileAlreadyBoundElsewhereBeforeReleasingOldBindings() {
        FileObject oldFile = file(10L, KEY_A, "BOUND", OWNER.id());
        oldFile.setBoundRecordId(900L);
        oldFile.setBoundQuestionId(6L);
        AnswerAttachment oldAttachment = attachment(70L, 500L, 900L, 6L, 10L);
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of(oldAttachment));
        when(fileObjectMapper.selectBatchIds(any())).thenReturn(List.of(oldFile));
        FileObject foreignBound = file(20L, KEY_B, "BOUND", OWNER.id());
        foreignBound.setBoundRecordId(901L);
        foreignBound.setBoundQuestionId(7L);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.syncAnswerAttachments(500L, 900L, 6L, List.of(foreignBound), NOW));

        assertEquals(409, ex.getStatus().value());
        verify(answerAttachmentMapper, never()).deleteById(70L);
        verify(answerAttachmentMapper, never()).insert(any(AnswerAttachment.class));
        assertEquals("BOUND", oldFile.getStatus());
        assertEquals(900L, oldFile.getBoundRecordId());
    }

    @Test
    void syncRejectsDuplicateDesiredFilesAndMismatchedExistingQuestion() {
        FileObject temp = file(10L, KEY_A, "TEMP", OWNER.id());
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of());
        BusinessException duplicate = assertThrows(BusinessException.class,
                () -> service.syncAnswerAttachments(500L, 900L, 6L, List.of(temp, temp), NOW));
        assertEquals(400, duplicate.getStatus().value());

        FileObject boundFile = file(10L, KEY_A, "BOUND", OWNER.id());
        boundFile.setBoundRecordId(900L);
        boundFile.setBoundQuestionId(7L);
        AnswerAttachment wrongQuestion = attachment(70L, 500L, 900L, 7L, 10L);
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of(wrongQuestion));
        when(fileObjectMapper.selectBatchIds(any())).thenReturn(List.of(boundFile));
        BusinessException mismatch = assertThrows(BusinessException.class,
                () -> service.syncAnswerAttachments(500L, 900L, 6L, List.of(boundFile), NOW));
        assertEquals(409, mismatch.getStatus().value());
    }

    @Test
    void clearAnswerAttachmentsReleasesFileToTemp() {
        FileObject boundFile = file(10L, KEY_A, "BOUND", OWNER.id());
        boundFile.setBoundRecordId(900L);
        boundFile.setBoundQuestionId(6L);
        AnswerAttachment existing = attachment(70L, 500L, 900L, 6L, 10L);
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of(existing));
        when(fileObjectMapper.selectBatchIds(any())).thenReturn(List.of(boundFile));

        service.clearAnswerAttachments(500L, NOW);

        verify(answerAttachmentMapper).deleteById(70L);
        assertEquals("TEMP", boundFile.getStatus());
        assertNull(boundFile.getBoundRecordId());
        assertNull(boundFile.getBoundQuestionId());
        verify(fileObjectMapper, never()).updateById(any(FileObject.class));
    }

    @Test
    void boundFileCannotBeDeletedByOwner() {
        FileObject bound = file(10L, KEY_A, "BOUND", OWNER.id());
        bound.setBoundRecordId(900L);
        bound.setBoundQuestionId(6L);
        when(fileObjectMapper.selectByFileKeyForUpdate(KEY_A)).thenReturn(bound);

        BusinessException ex = assertThrows(BusinessException.class, () -> service.delete(KEY_A));

        assertEquals(409, ex.getStatus().value());
        assertTrue(ex.getMessage().contains("不能删除"));
        verify(storageProvider, never()).delete(any());
        assertEquals("BOUND", bound.getStatus());
    }

    @Test
    void teacherStillCannotReadStudentsFile() {
        OwnerFileAccessPolicy policy = new OwnerFileAccessPolicy();
        FileObject bound = file(10L, KEY_A, "BOUND", OWNER.id());
        assertTrue(policy.canRead(bound, OWNER));
        assertFalse(policy.canRead(bound, OTHER));
        assertFalse(policy.canRead(bound, TEACHER));
        assertFalse(policy.canRead(bound, null));
    }
}