package com.easyexam.grade.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.file.entity.AnswerAttachment;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.mapper.AnswerAttachmentMapper;
import com.easyexam.file.mapper.FileObjectMapper;
import com.easyexam.file.service.FileDownload;
import com.easyexam.file.service.FileStorageService;
import com.easyexam.security.LoginUser;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.fasterxml.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ReviewAttachmentAccessServiceTest {

    private static final Long TEACHER_ID = 1L;
    private static final Long EXAM_ID = 100L;
    private static final Long RECORD_ID = 900L;
    private static final Long ANSWER_ID = 5000L;
    private static final Long QUESTION_ID = 3L;
    private static final String FILE_KEY = "f_0123456789abcdef0123456789abcdef";

    @Mock
    private FileObjectMapper fileObjectMapper;
    @Mock
    private AnswerAttachmentMapper answerAttachmentMapper;
    @Mock
    private AnswerRecordMapper answerRecordMapper;
    @Mock
    private ExamRecordMapper examRecordMapper;
    @Mock
    private ExamMapper examMapper;
    @Mock
    private FileStorageService fileStorageService;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private ReviewAttachmentAccessService service;
    private FileObject file;
    private AnswerAttachment attachment;
    private AnswerRecord answer;
    private ExamRecord record;
    private Exam exam;

    @BeforeEach
    void setUp() throws Exception {
        service = new ReviewAttachmentAccessService(fileObjectMapper, answerAttachmentMapper,
                answerRecordMapper, examRecordMapper, examMapper, fileStorageService, objectMapper);

        file = new FileObject();
        file.setId(77L);
        file.setFileKey(FILE_KEY);
        file.setOriginalName("作业.png");
        file.setStoredPath("2026/12/abc.png");
        file.setContentType("image/png");
        file.setFileKind("IMAGE");
        file.setSizeBytes(12L);
        file.setUploaderId(3L);
        file.setStatus("BOUND");
        file.setBoundRecordId(RECORD_ID);
        file.setBoundQuestionId(QUESTION_ID);

        attachment = new AnswerAttachment();
        attachment.setId(11L);
        attachment.setAnswerRecordId(ANSWER_ID);
        attachment.setExamRecordId(RECORD_ID);
        attachment.setQuestionId(QUESTION_ID);
        attachment.setFileId(77L);

        answer = new AnswerRecord();
        answer.setId(ANSWER_ID);
        answer.setExamRecordId(RECORD_ID);
        answer.setQuestionId(QUESTION_ID);
        answer.setQuestionType("MEDIA");
        answer.setGradingStatus("PENDING_MANUAL");
        answer.setAnswerJson("{\"attachmentKeys\":[\"" + FILE_KEY + "\"]}");

        record = new ExamRecord();
        record.setId(RECORD_ID);
        record.setExamId(EXAM_ID);
        record.setStudentId(3L);
        record.setStatus("SUBMITTED");
        record.setGradingStatus("PENDING_MANUAL");
        record.setPaperSnapshot(objectMapper.writeValueAsString(List.of(
                new PaperSnapshotItem(QUESTION_ID, "MEDIA", "上传截图", List.of(), "", "", 1,
                        new BigDecimal("10.00"), 1, "MANUAL", null))));

        exam = new Exam();
        exam.setId(EXAM_ID);
        exam.setPublisherId(TEACHER_ID);

        when(fileStorageService.validateFileKeyForReview(FILE_KEY)).thenReturn(FILE_KEY);
        when(fileObjectMapper.selectOne(any())).thenReturn(file);
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of(attachment));
        when(answerRecordMapper.selectById(ANSWER_ID)).thenReturn(answer);
        when(examRecordMapper.selectById(RECORD_ID)).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam);
        when(fileStorageService.openAuthorizedFile(file))
                .thenReturn(new FileDownload(file, new ByteArrayInputStream(new byte[]{1, 2, 3})));
        loginAs(TEACHER_ID, "TEACHER");
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void owningTeacherCanDownloadBoundSubmittedMediaAttachment() {
        FileDownload download = service.downloadForReview(FILE_KEY);
        assertThat(download.file().getFileKey()).isEqualTo(FILE_KEY);
        verify(fileStorageService).openAuthorizedFile(file);
    }

    @Test
    void otherTeacherGets404() {
        loginAs(2L, "TEACHER");
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("附件不存在或无权访问");
        verify(fileStorageService, never()).openAuthorizedFile(any());
    }

    @Test
    void studentGets403() {
        loginAs(3L, "STUDENT");
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("仅教师");
    }

    @Test
    void anonymousGets401() {
        SecurityContextHolder.clearContext();
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("未登录");
    }

    @Test
    void tempPendingOrDeletedFileGets404() {
        for (String status : List.of("TEMP", "PENDING_DELETE", "DELETED")) {
            file.setStatus(status);
            assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                    .isInstanceOf(BusinessException.class)
                    .hasMessageContaining("附件不存在或无权访问");
        }
    }

    @Test
    void unboundAttachmentGets404() {
        when(answerAttachmentMapper.selectList(any())).thenReturn(List.of());
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("附件不存在或无权访问");
    }

    @Test
    void crossExamOrMismatchedAttachmentGets404() {
        attachment.setExamRecordId(999L);
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("附件不存在或无权访问");

        attachment.setExamRecordId(RECORD_ID);
        attachment.setQuestionId(999L);
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("附件不存在或无权访问");
    }

    @Test
    void inProgressRecordGets404() {
        record.setStatus("IN_PROGRESS");
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("附件不存在或无权访问");
    }

    @Test
    void nonMediaQuestionGets404() throws Exception {
        record.setPaperSnapshot(objectMapper.writeValueAsString(List.of(
                new PaperSnapshotItem(QUESTION_ID, "SHORT", "简答", List.of(), "", "", 1,
                        new BigDecimal("10.00"), 1, "MANUAL", null))));
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("附件不存在或无权访问");
    }

    @Test
    void autoGradedOrMissingAnswerGets404() {
        answer.setGradingStatus("AUTO_GRADED");
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("附件不存在或无权访问");

        when(answerRecordMapper.selectById(ANSWER_ID)).thenReturn(null);
        assertThatThrownBy(() -> service.downloadForReview(FILE_KEY))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("附件不存在或无权访问");
    }

    @Test
    void publishedCompletedRecordStillAllowsTeacherReviewDownload() {
        record.setGradingStatus("COMPLETED");
        record.setReleaseStatus("PUBLISHED");
        answer.setGradingStatus("GRADED_MANUAL");
        assertThat(service.downloadForReview(FILE_KEY)).isNotNull();
    }

    private void loginAs(Long id, String role) {
        LoginUser user = new LoginUser(id, "user" + id, "用户", role);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                user, null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }
}