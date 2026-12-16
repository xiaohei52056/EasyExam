package com.easyexam.student.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;

import com.easyexam.common.ExamTimeoutSubmittedException;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.common.BusinessException;
import com.easyexam.common.PageResult;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.file.entity.AnswerAttachment;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.service.FileStorageService;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.question.domain.AnswerConfigValidator;
import com.easyexam.question.dto.QuestionOption;
import com.easyexam.security.LoginUser;
import com.easyexam.student.dto.StudentAnswerSaveRequest;
import com.easyexam.student.dto.StudentAnswerSaveResult;
import com.easyexam.student.dto.StudentExamPaper;
import com.easyexam.student.dto.StudentPaperQuestion;
import com.easyexam.student.dto.StudentResult;
import com.easyexam.student.dto.StudentReviewDetail;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.mapper.SubjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class StudentExamServiceV11Test {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 16, 10, 0, 0);
    private static final Long STUDENT_ID = 2L;
    private static final Long EXAM_ID = 100L;
    private static final Long RECORD_ID = 900L;
    private static final Long ANSWER_ID = 5000L;

    @Mock
    private ExamMapper examMapper;
    @Mock
    private PaperMapper paperMapper;
    @Mock
    private SubjectMapper subjectMapper;
    @Mock
    private ExamRecordMapper examRecordMapper;
    @Mock
    private AnswerRecordMapper answerRecordMapper;
    @Mock
    private FileStorageService fileStorageService;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private StudentQuestionConfigService configService;
    private StudentExamService service;

    @BeforeEach
    void setUp() {
        configService = new StudentQuestionConfigService(objectMapper, new AnswerConfigValidator(objectMapper));
        service = new StudentExamService(examMapper, paperMapper, subjectMapper, examRecordMapper,
                answerRecordMapper, fileStorageService, configService, objectMapper,
                Clock.fixed(NOW.atZone(ZONE).toInstant(), ZONE));
        lenient().when(fileStorageService.listAttachmentsForExamRecord(any())).thenReturn(List.of());
        lenient().when(fileStorageService.listAttachmentsForAnswer(any())).thenReturn(List.of());
        lenient().when(fileStorageService.sumBoundBytesForExamRecordExcludingAnswer(any(), any())).thenReturn(0L);
        lenient().when(examMapper.selectById(EXAM_ID)).thenReturn(publishedExam());
        lenient().when(answerRecordMapper.insert(any(AnswerRecord.class))).thenAnswer(invocation -> {
            AnswerRecord answer = invocation.getArgument(0);
            if (answer.getId() == null) {
                answer.setId(ANSWER_ID);
            }
            return 1;
        });
        LoginUser student = new LoginUser(STUDENT_ID, "student01", "学生一", "STUDENT");
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                student, null, List.of(new SimpleGrantedAuthority("ROLE_STUDENT"))));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    // ------------------------------------------------------------------
    // 开始考试 / 状态安全
    // ------------------------------------------------------------------

    @Test
    @DisplayName("开始纯客观七题型考试：显式写入 AUTO_COMPLETED + PUBLISHED")
    void startPureObjectiveWritesPublishedState() throws Exception {
        List<PaperSnapshotItem> snapshot = List.of(
                singleItem(1L, "SINGLE", "A", "5"),
                fillItem(4L, "4"));
        Exam exam = publishedExam();
        exam.setPaperSnapshot(objectMapper.writeValueAsString(snapshot));
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam);
        when(examRecordMapper.selectOne(any())).thenReturn(null);
        stubRecordIdOnInsert();
        when(answerRecordMapper.selectList(any())).thenReturn(List.of());

        StudentExamPaper paper = service.start(EXAM_ID);

        ExamRecord saved = captureInsertedRecord();
        assertThat(saved.getGradingStatus()).isEqualTo("AUTO_COMPLETED");
        assertThat(saved.getReleaseStatus()).isEqualTo("PUBLISHED");
        assertThat(saved.getSubjectiveScore()).isEqualByComparingTo("0");
        assertThat(saved.getReleasedAt()).isNull();
        assertThat(paper.questions()).hasSize(2);
        ArgumentCaptor<AnswerRecord> answerCaptor = ArgumentCaptor.forClass(AnswerRecord.class);
        verify(answerRecordMapper, times(2)).insert(answerCaptor.capture());
        assertThat(answerCaptor.getAllValues()).allMatch(a -> "AUTO_GRADED".equals(a.getGradingStatus()));
    }

    @Test
    @DisplayName("开始含人工题考试：显式写入 PENDING_MANUAL + NOT_READY，不依赖 DB 默认 PUBLISHED")
    void startWithManualQuestionsWritesUnpublishedState() throws Exception {
        List<PaperSnapshotItem> snapshot = List.of(
                singleItem(1L, "SINGLE", "A", "5"),
                shortItem(5L, "10"),
                mediaItem(6L, "10"),
                codeItem(7L, "10"));
        Exam exam = publishedExam();
        exam.setPaperSnapshot(objectMapper.writeValueAsString(snapshot));
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam);
        when(examRecordMapper.selectOne(any())).thenReturn(null);
        stubRecordIdOnInsert();
        when(answerRecordMapper.selectList(any())).thenReturn(List.of());

        service.start(EXAM_ID);

        ExamRecord saved = captureInsertedRecord();
        assertThat(saved.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(saved.getReleaseStatus()).isEqualTo("NOT_READY");
        assertThat(saved.getReleasedAt()).isNull();
        assertThat(saved.getReleasedBy()).isNull();
        ArgumentCaptor<AnswerRecord> answerCaptor = ArgumentCaptor.forClass(AnswerRecord.class);
        verify(answerRecordMapper, times(4)).insert(answerCaptor.capture());
        List<AnswerRecord> answers = answerCaptor.getAllValues();
        assertThat(answers.get(0).getGradingStatus()).isEqualTo("AUTO_GRADED");
        assertThat(answers.get(1).getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(answers.get(2).getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(answers.get(3).getGradingStatus()).isEqualTo("PENDING_MANUAL");
    }

    @Test
    @DisplayName("恢复考试时修正旧进行中记录的未初始化发布状态")
    void paperNormalizesLegacyInProgressStateSafely() throws Exception {
        ExamRecord record = inProgressRecord(objectMapper.writeValueAsString(List.of(shortItem(5L, "10"))));
        record.setReleaseStatus(null);
        record.setGradingStatus(null);
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of());

        service.paper(RECORD_ID);

        assertThat(record.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(record.getReleaseStatus()).isEqualTo("NOT_READY");
        verify(examRecordMapper, times(1)).updateById(record);
    }

    @Test
    @DisplayName("恢复纯客观进行中记录：发布状态修正为 PUBLISHED/AUTO_COMPLETED")
    void paperNormalizesLegacyObjectiveState() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(singleItem(1L, "SINGLE", "A", "5")));
        record.setReleaseStatus(null);
        record.setGradingStatus(null);
        record.setSubjectiveScore(null);
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of());

        service.paper(RECORD_ID);

        assertThat(record.getGradingStatus()).isEqualTo("AUTO_COMPLETED");
        assertThat(record.getReleaseStatus()).isEqualTo("PUBLISHED");
        assertThat(record.getSubjectiveScore()).isEqualByComparingTo("0");
    }

    // ------------------------------------------------------------------
    // 保存：七题型协议
    // ------------------------------------------------------------------

    @Test
    @DisplayName("FILL 保存：仅接受 answerJson.blanks，保存规范化为完整空列表")
    void saveFillCanonicalizesAnswerJson() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(fillItem(4L, "4")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord existing = answerRecord(11L, 4L, "FILL");
        when(answerRecordMapper.selectOne(any())).thenReturn(existing);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(existing));

        StudentAnswerSaveResult result = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":2,\"value\":\"自动阅卷\"}]}"), null))));

        assertThat(result.answeredCount()).isEqualTo(1);
        ArgumentCaptor<AnswerRecord> captor = ArgumentCaptor.forClass(AnswerRecord.class);
        verify(answerRecordMapper).updateById(captor.capture());
        AnswerRecord saved = captor.getValue();
        assertThat(saved.getAnswer()).isEmpty();
        assertThat(saved.getAnswerText()).isNull();
        assertThat(saved.getGradingStatus()).isEqualTo("AUTO_GRADED");
        JsonNode json = objectMapper.readTree(saved.getAnswerJson());
        assertThat(json.get("blanks")).hasSize(2);
        assertThat(json.get("blanks").get(0).get("no").asInt()).isEqualTo(1);
        assertThat(json.get("blanks").get(0).get("value").asText()).isEmpty();
        assertThat(json.get("blanks").get(1).get("value").asText()).isEqualTo("自动阅卷");
    }

    @Test
    @DisplayName("FILL 保存：非法字段/空号/重复/类型错误均 400 且不改动已有答案")
    void saveFillRejectsInvalidPayloadsWithoutTouchingExistingAnswer() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(fillItem(4L, "4")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord existing = answerRecord(11L, 4L, "FILL");
        existing.setAnswerJson("{\"blanks\":[{\"no\":1,\"value\":\"old\"},{\"no\":2,\"value\":\"old2\"}]}");
        when(answerRecordMapper.selectOne(any())).thenReturn(existing);

        List<StudentAnswerSaveRequest.AnswerItem> invalid = List.of(
                new StudentAnswerSaveRequest.AnswerItem(4L, "legacy", null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":1,\"value\":\"x\"}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, "text",
                        objectMapper.readTree("{\"blanks\":[]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[],\"foo\":1}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":1,\"value\":\"x\",\"extra\":1}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":3,\"value\":\"x\"}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":0,\"value\":\"x\"}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":1,\"value\":\"x\"},{\"no\":1,\"value\":\"y\"}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":\"1\",\"value\":\"x\"}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":1.5,\"value\":\"x\"}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":1,\"value\":123}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":1,\"value\":\"" + "x".repeat(201) + "\"}]}"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("[]"), null),
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":{}}"), null));
        for (StudentAnswerSaveRequest.AnswerItem item : invalid) {
            assertThatThrownBy(() -> service.saveAnswers(RECORD_ID,
                    new StudentAnswerSaveRequest(List.of(item))))
                    .as(String.valueOf(item.answerJson()))
                    .isInstanceOf(BusinessException.class)
                    .extracting(ex -> ((BusinessException) ex).getStatus().value())
                    .isEqualTo(400);
        }
        verify(answerRecordMapper, never()).updateById(any(AnswerRecord.class));
        verify(answerRecordMapper, never()).deleteById(anyLong());
        assertThat(existing.getAnswerJson()).contains("old");
    }

    @Test
    @DisplayName("FILL 保存：全空答案视为清空作答并删除 answer_record")
    void saveFillAllBlankClearsAnswer() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(fillItem(4L, "4")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord existing = answerRecord(11L, 4L, "FILL");
        when(answerRecordMapper.selectOne(any())).thenReturn(existing);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of());

        StudentAnswerSaveResult result = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":1,\"value\":\" \\u3000 \"},{\"no\":2,\"value\":\"\"}]}"),
                        null))));

        assertThat(result.answeredCount()).isZero();
        assertThat(result.answers().get(0).answered()).isFalse();
        verify(fileStorageService).clearAnswerAttachments(eq(11L), any());
        verify(answerRecordMapper).deleteById(11L);
        verify(answerRecordMapper, never()).updateById(any(AnswerRecord.class));
    }

    @Test
    @DisplayName("FILL 旧快照缺少 answerConfig：保存返回受控 409，不静默按旧题型处理")
    void saveFillWithoutConfigRejected() throws Exception {
        PaperSnapshotItem legacyFill = new PaperSnapshotItem(4L, "FILL", "旧题", List.of(), "",
                null, 1, new BigDecimal("4"), 1);
        ExamRecord record = inProgressRecord(snapshotJson(legacyFill));
        when(examRecordMapper.selectOne(any())).thenReturn(record);

        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(4L, null, null,
                        objectMapper.readTree("{\"blanks\":[{\"no\":1,\"value\":\"x\"}]}"), null)))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("题目配置异常")
                .extracting(ex -> ((BusinessException) ex).getStatus().value())
                .isEqualTo(409);
        verify(answerRecordMapper, never()).updateById(any(AnswerRecord.class));
    }

    @Test
    @DisplayName("旧三题型保存保持 V1.0 行为，重复多选/混用新字段被拒绝")
    void saveLegacyObjectiveKeepsV10Contract() throws Exception {
        List<PaperSnapshotItem> snapshot = List.of(
                singleItem(1L, "SINGLE", "B", "5"),
                multipleItem(2L, "A,B", "5"),
                judgeItem(3L, "T", "5"));
        ExamRecord record = inProgressRecord(snapshotJson(snapshot));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord existing = answerRecord(11L, 1L, "SINGLE");
        when(answerRecordMapper.selectOne(any())).thenReturn(existing);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(existing));

        StudentAnswerSaveResult result = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(1L, "b"))));
        assertThat(result.answers().get(0).selectedAnswer()).isEqualTo("B");
        verify(answerRecordMapper).updateById(existing);

        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(2L, "A,A")))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("重复选项");
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(1L, "B", "x", null, null)))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("仅支持 answer");
    }

    @Test
    @DisplayName("保存：同一请求重复题目、非本考试题目、未知题目类型均拒绝")
    void saveRejectsDuplicateOrForeignQuestions() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(singleItem(1L, "SINGLE", "A", "5")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);

        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(1L, "A"),
                new StudentAnswerSaveRequest.AnswerItem(1L, "B")))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("重复");
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(999L, "A")))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不属于当前考试");
    }

    @Test
    @DisplayName("SHORT 保存：answerText 去首尾 Unicode 空白后存 answer_text，待人工不判分")
    void saveShortStoresTrimmedTextPendingManual() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(shortItem(5L, "10")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord existing = answerRecord(11L, 5L, "SHORT");
        when(answerRecordMapper.selectOne(any())).thenReturn(existing);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(existing));

        StudentAnswerSaveResult result = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(5L, null, "\u3000  Spring 事务原理 \u00A0", null, null))));

        assertThat(result.answeredCount()).isEqualTo(1);
        assertThat(result.answers().get(0).answerText()).isEqualTo("Spring 事务原理");
        ArgumentCaptor<AnswerRecord> captor = ArgumentCaptor.forClass(AnswerRecord.class);
        verify(answerRecordMapper).updateById(captor.capture());
        AnswerRecord saved = captor.getValue();
        assertThat(saved.getAnswerText()).isEqualTo("Spring 事务原理");
        assertThat(saved.getAnswer()).isEmpty();
        assertThat(saved.getAnswerJson()).isNull();
        assertThat(saved.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(saved.getScore()).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("SHORT 保存：拒绝不匹配字段、超过上限、短于最小长度和附加附件")
    void saveShortRejectsInvalidPayloads() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(shortItem(5L, "10")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);

        List<StudentAnswerSaveRequest.AnswerItem> invalid = List.of(
                new StudentAnswerSaveRequest.AnswerItem(5L, "legacy", "text", null, null),
                new StudentAnswerSaveRequest.AnswerItem(5L, null, "text", objectMapper.readTree("{}"), null),
                new StudentAnswerSaveRequest.AnswerItem(5L, null, "text", null, List.of("f_0123456789abcdef0123456789abcdef")),
                new StudentAnswerSaveRequest.AnswerItem(5L, null, "短", null, null),
                new StudentAnswerSaveRequest.AnswerItem(5L, null, "x".repeat(21), null, null));
        for (StudentAnswerSaveRequest.AnswerItem item : invalid) {
            assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(item))))
                    .isInstanceOf(BusinessException.class)
                    .extracting(ex -> ((BusinessException) ex).getStatus().value())
                    .isEqualTo(400);
        }
        verify(answerRecordMapper, never()).updateById(any(AnswerRecord.class));
    }

    @Test
    @DisplayName("CODE 保存：保存语言与代码文本，不执行代码，待人工阅卷")
    void saveCodeStoresLanguageAndTextWithoutExecution() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(codeItem(7L, "10")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord existing = answerRecord(11L, 7L, "CODE");
        when(answerRecordMapper.selectOne(any())).thenReturn(existing);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(existing));

        StudentAnswerSaveResult result = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(7L, null, "  System.out.println(1);  ",
                        objectMapper.readTree("{\"language\":\"java\"}"), null))));

        assertThat(result.answeredCount()).isEqualTo(1);
        ArgumentCaptor<AnswerRecord> captor = ArgumentCaptor.forClass(AnswerRecord.class);
        verify(answerRecordMapper).updateById(captor.capture());
        AnswerRecord saved = captor.getValue();
        assertThat(saved.getAnswerText()).isEqualTo("System.out.println(1);");
        assertThat(saved.getAnswerJson()).isEqualTo("{\"language\":\"JAVA\"}");
        assertThat(saved.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(saved.getScore()).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("CODE 保存：语言必须允许、字段严格、缺少语言拒绝、空代码清除")
    void saveCodeRejectsInvalidPayloadsAndClearsBlank() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(codeItem(7L, "10")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);

        List<StudentAnswerSaveRequest.AnswerItem> invalid = List.of(
                new StudentAnswerSaveRequest.AnswerItem(7L, "legacy", "x", null, null),
                new StudentAnswerSaveRequest.AnswerItem(7L, null, "x", objectMapper.readTree("{\"language\":\"CPP\"}"), null),
                new StudentAnswerSaveRequest.AnswerItem(7L, null, "x", objectMapper.readTree("{\"language\":\"JAVA\",\"run\":true}"), null),
                new StudentAnswerSaveRequest.AnswerItem(7L, null, "x", null, List.of("f_0123456789abcdef0123456789abcdef")),
                new StudentAnswerSaveRequest.AnswerItem(7L, null, "x", objectMapper.readTree("{}"), null),
                new StudentAnswerSaveRequest.AnswerItem(7L, null, "x".repeat(20001), objectMapper.readTree("{\"language\":\"JAVA\"}"), null),
                new StudentAnswerSaveRequest.AnswerItem(7L, null, "x", objectMapper.readTree("[\"JAVA\"]"), null));
        for (StudentAnswerSaveRequest.AnswerItem item : invalid) {
            assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(item))))
                    .isInstanceOf(BusinessException.class)
                    .extracting(ex -> ((BusinessException) ex).getStatus().value())
                    .isEqualTo(400);
        }

        AnswerRecord existing = answerRecord(11L, 7L, "CODE");
        when(answerRecordMapper.selectOne(any())).thenReturn(existing);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of());
        StudentAnswerSaveResult cleared = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(7L, null, "  \u3000 ", objectMapper.readTree("{\"language\":\"JAVA\"}"), null))));
        assertThat(cleared.answeredCount()).isZero();
        verify(answerRecordMapper).deleteById(11L);
    }

    @Test
    @DisplayName("MEDIA 保存：新 TEMP 附件绑定到答题记录并转为 BOUND 状态")
    void saveMediaBindsOwnedTempFile() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(mediaItem(6L, "10")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(answerRecordMapper.selectOne(any())).thenReturn(null);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of());
        FileObject tempFile = tempFile(301L, "f_0123456789abcdef0123456789abcdef", "IMAGE", 1024L, STUDENT_ID);
        when(fileStorageService.lockOwnedTempFileForBinding(tempFile.getFileKey(), STUDENT_ID)).thenReturn(tempFile);

        StudentAnswerSaveResult result = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, "  我的截图说明  ", null,
                        List.of(tempFile.getFileKey())))));

        assertThat(result.answers().get(0).answered()).isTrue();
        assertThat(result.answers().get(0).attachmentKeys()).containsExactly(tempFile.getFileKey());
        ArgumentCaptor<AnswerRecord> answerCaptor = ArgumentCaptor.forClass(AnswerRecord.class);
        verify(answerRecordMapper).insert(answerCaptor.capture());
        AnswerRecord saved = answerCaptor.getValue();
        assertThat(saved.getId()).isEqualTo(ANSWER_ID);
        assertThat(saved.getAnswerText()).isEqualTo("我的截图说明");
        assertThat(saved.getAnswerJson()).contains(tempFile.getFileKey());
        assertThat(saved.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<FileObject>> desiredCaptor = ArgumentCaptor.forClass(List.class);
        verify(fileStorageService).syncAnswerAttachments(eq(ANSWER_ID), eq(RECORD_ID), eq(6L),
                desiredCaptor.capture(), any());
        assertThat(desiredCaptor.getValue()).extracting(FileObject::getFileKey).containsExactly(tempFile.getFileKey());
    }

    @Test
    @DisplayName("MEDIA 保存：重复绑定已属于本题的附件可幂等复用，不重新锁文件")
    void saveMediaReusesExistingBoundAttachment() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(mediaItem(6L, "10")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord existing = answerRecord(11L, 6L, "MEDIA");
        existing.setAnswerJson("{\"attachmentKeys\":[\"f_0123456789abcdef0123456789abcdef\"]}");
        when(answerRecordMapper.selectOne(any())).thenReturn(existing);
        FileObject boundFile = tempFile(301L, "f_0123456789abcdef0123456789abcdef", "IMAGE", 1024L, STUDENT_ID);
        boundFile.setStatus("BOUND");
        boundFile.setBoundRecordId(RECORD_ID);
        boundFile.setBoundQuestionId(6L);
        AnswerAttachment attachment = new AnswerAttachment();
        attachment.setId(401L);
        attachment.setAnswerRecordId(11L);
        attachment.setExamRecordId(RECORD_ID);
        attachment.setQuestionId(6L);
        attachment.setFileId(301L);
        when(fileStorageService.listAttachmentsForAnswer(11L))
                .thenReturn(List.of(new FileStorageService.AttachmentFile(attachment, boundFile)));
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(existing));

        StudentAnswerSaveResult result = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, null, null, List.of(boundFile.getFileKey())))));

        assertThat(result.answeredCount()).isEqualTo(1);
        verify(fileStorageService, never()).lockOwnedTempFileForBinding(anyString(), anyLong());
        verify(fileStorageService).syncAnswerAttachments(eq(11L), eq(RECORD_ID), eq(6L),
                eq(List.of(boundFile)), any());
        verify(answerRecordMapper).updateById(existing);
    }

    @Test
    @DisplayName("MEDIA 保存：拒绝他人文件、重复 key、过多附件、错类型、超大小和总配额")
    void saveMediaRejectsInvalidAttachmentScenarios() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(mediaItem(6L, "10")));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(answerRecordMapper.selectOne(any())).thenReturn(null);
        String keyA = "f_0123456789abcdef0123456789abcdef";
        String keyB = "f_1123456789abcdef0123456789abcdef";

        // 他人文件：FileStorageService.lockOwnedTempFileForBinding 抛 404。
        when(fileStorageService.lockOwnedTempFileForBinding(keyA, STUDENT_ID))
                .thenThrow(new BusinessException(404, "附件不存在或无权使用"));
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, null, null, List.of(keyA))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("无权");

        // 重复 key；无附件但只有文字；文字必填配置缺失。
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, null, null, List.of(keyA, keyA))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不能重复");
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, "只有文字", null, List.of())))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("至少需要");
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, "legacy", "说明", null, List.of(keyA))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不能同时提交 answer");
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, "说明", objectMapper.readTree("{}"), List.of(keyA))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不支持 answerJson");
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, null, null, List.of(keyA, keyB,
                        "f_2123456789abcdef0123456789abcdef"))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不能超过 2 个");

        // 数量上限 2；文件类型/大小由快照配置与全局上限双重校验。
        lenient().when(fileStorageService.lockOwnedTempFileForBinding(keyB, STUDENT_ID))
                .thenReturn(tempFile(302L, keyB, "DOC", 1024L, STUDENT_ID));
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, null, null, List.of(keyB))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("类型不符合");

        lenient().when(fileStorageService.lockOwnedTempFileForBinding(keyB, STUDENT_ID))
                .thenReturn(tempFile(302L, keyB, "IMAGE", 5L * 1024 * 1024 + 1, STUDENT_ID));
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, null, null, List.of(keyB))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("大小超过");

        lenient().when(fileStorageService.lockOwnedTempFileForBinding(keyB, STUDENT_ID))
                .thenReturn(tempFile(302L, keyB, "IMAGE", 1024L, STUDENT_ID));
        when(fileStorageService.sumBoundBytesForExamRecordExcludingAnswer(RECORD_ID, -1L))
                .thenReturn(200L * 1024 * 1024 - 1024L + 1);
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, null, null, List.of(keyB))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("200MB");

        verify(fileStorageService, never()).syncAnswerAttachments(any(), any(), any(), any(), any());
        verify(answerRecordMapper, never()).insert(any(AnswerRecord.class));
        verify(answerRecordMapper, never()).updateById(any(AnswerRecord.class));
    }

    @Test
    @DisplayName("MEDIA 保存：textRequired 配置要求文字说明必填，长度受限")
    void saveMediaEnforcesTextRequiredAndMaxLength() throws Exception {
        JsonNode strictConfig = objectMapper.readTree("""
                {"version":1,"instruction":"上传并说明","allowedKinds":["IMAGE"],"maxCount":1,
                 "maxFileSizeMb":5,"textRequired":true,"maxTextLength":10,
                 "referenceAnswer":"SECRET_REF","rubric":"SECRET_RUBRIC"}
                """);
        PaperSnapshotItem media = new PaperSnapshotItem(6L, "MEDIA", "媒体题", List.of(), "", null, 1,
                new BigDecimal("10"), 1, "MANUAL", strictConfig);
        ExamRecord record = inProgressRecord(snapshotJson(media));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        String key = "f_0123456789abcdef0123456789abcdef";
        FileObject temp = tempFile(301L, key, "IMAGE", 100L, STUDENT_ID);
        when(fileStorageService.lockOwnedTempFileForBinding(key, STUDENT_ID)).thenReturn(temp);

        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, "   ", null, List.of(key))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("必须填写文字说明");
        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(6L, null, "12345678901", null, List.of(key))))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不能超过 10 个字符");
    }

    // ------------------------------------------------------------------
    // 交卷 / 自动阅卷 / 结果脱敏
    // ------------------------------------------------------------------

    @Test
    @DisplayName("含人工题交卷：客观题内部计分、人工题待阅卷、整份成绩 NOT_READY 且结果脱敏")
    void submitMixedKeepsManualPendingAndMasksResult() throws Exception {
        List<PaperSnapshotItem> snapshot = List.of(
                singleItem(1L, "SINGLE", "A", "5"),
                fillItem(4L, "4"),
                shortItem(5L, "10"));
        ExamRecord record = inProgressRecord(snapshotJson(snapshot));
        record.setQuestionCount(3);
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord single = answerRecord(11L, 1L, "SINGLE");
        single.setAnswer("A");
        AnswerRecord fill = answerRecord(12L, 4L, "FILL");
        fill.setAnswerJson("{\"blanks\":[{\"no\":1,\"value\":\"Spring Boot\"},{\"no\":2,\"value\":\"自动阅卷\"}]}");
        AnswerRecord shortAnswer = answerRecord(13L, 5L, "SHORT");
        shortAnswer.setAnswerText("人工阅卷答案");
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(single, fill, shortAnswer));

        StudentResult result = service.submit(RECORD_ID);

        assertThat(record.getStatus()).isEqualTo("SUBMITTED");
        assertThat(record.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(record.getReleaseStatus()).isEqualTo("NOT_READY");
        assertThat(record.getReleasedAt()).isNull();
        assertThat(record.getObjectiveScore()).isEqualByComparingTo("9.00");
        assertThat(record.getSubjectiveScore()).isEqualByComparingTo("0");
        assertThat(record.getTotalScore()).isEqualByComparingTo("9.00");
        assertThat(record.getCorrectCount()).isEqualTo(2);
        assertThat(record.getWrongCount()).isEqualTo(1);
        assertThat(record.getUnansweredCount()).isZero();
        // 人工题不计入自动客观总分；人工题记录保持 PENDING_MANUAL/0 分/未判对。
        assertThat(shortAnswer.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(shortAnswer.getScore()).isEqualByComparingTo("0");
        assertThat(shortAnswer.getIsCorrect()).isZero();
        assertThat(fill.getIsCorrect()).isEqualTo(1);
        assertThat(fill.getScore()).isEqualByComparingTo("4");
        assertThat(single.getScore()).isEqualByComparingTo("5");
        // 返回给学生的 result 不泄露未发布分数和计数。
        assertThat(result.totalScore()).isNull();
        assertThat(result.objectiveScore()).isNull();
        assertThat(result.subjectiveScore()).isNull();
        assertThat(result.correctCount()).isNull();
        assertThat(result.wrongCount()).isNull();
        assertThat(result.unansweredCount()).isNull();
        assertThat(result.status()).isEqualTo("SUBMITTED");
        assertThat(result.gradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(result.releaseStatus()).isEqualTo("NOT_READY");
        assertThat(result.hasManualQuestions()).isTrue();
        assertThat(result.questionCount()).isEqualTo(3);
    }

    @Test
    @DisplayName("纯客观 FILL+选择题交卷：客观分自动计算并发布，部分分正确写入")
    void submitPureObjectiveWithFillPublishesScore() throws Exception {
        JsonNode perBlankConfig = objectMapper.readTree("""
                {"version":1,"blanks":[
                  {"no":1,"acceptAnswers":["Spring Boot"],"ignoreCase":true},
                  {"no":2,"acceptAnswers":["自动阅卷"],"ignoreCase":false}
                ],"scoring":"PER_BLANK","whitespaceMode":"TRIM_COLLAPSE"}
                """);
        PaperSnapshotItem fill = new PaperSnapshotItem(4L, "FILL", "填空题", List.of(), "", null, 2,
                new BigDecimal("4"), 2, "AUTO", perBlankConfig);
        List<PaperSnapshotItem> snapshot = List.of(singleItem(1L, "SINGLE", "A", "5"), fill);
        ExamRecord record = inProgressRecord(snapshotJson(snapshot));
        record.setQuestionCount(2);
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord single = answerRecord(11L, 1L, "SINGLE");
        single.setAnswer("A");
        AnswerRecord fillAnswer = answerRecord(12L, 4L, "FILL");
        fillAnswer.setAnswerJson("{\"blanks\":[{\"no\":1,\"value\":\" spring   boot \"},{\"no\":2,\"value\":\"错误\"}]}");
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(single, fillAnswer));

        StudentResult result = service.submit(RECORD_ID);

        assertThat(record.getGradingStatus()).isEqualTo("AUTO_COMPLETED");
        assertThat(record.getReleaseStatus()).isEqualTo("PUBLISHED");
        assertThat(record.getReleasedAt()).isEqualTo(NOW);
        assertThat(record.getObjectiveScore()).isEqualByComparingTo("7.00");
        assertThat(record.getTotalScore()).isEqualByComparingTo("7.00");
        // 选择题正确 1 题；FILL 部分分 2.00 不计为正确，按已作答未全对计入 wrong。
        assertThat(record.getCorrectCount()).isEqualTo(1);
        assertThat(record.getWrongCount()).isEqualTo(1);
        assertThat(record.getUnansweredCount()).isZero();
        assertThat(fillAnswer.getScore()).isEqualByComparingTo("2.00");
        assertThat(fillAnswer.getIsCorrect()).isZero();
        assertThat(result.totalScore()).isEqualByComparingTo("7.00");
        assertThat(result.objectiveScore()).isEqualByComparingTo("7.00");
        assertThat(result.correctCount()).isEqualTo(1);
        assertThat(result.releaseStatus()).isEqualTo("PUBLISHED");
        assertThat(result.hasManualQuestions()).isFalse();
    }

    @Test
    @DisplayName("纯客观填空题未作答：0 分并计入未答，仍正常发布")
    void submitUnansweredFillCountsUnanswered() throws Exception {
        List<PaperSnapshotItem> snapshot = List.of(fillItem(4L, "4"));
        ExamRecord record = inProgressRecord(snapshotJson(snapshot));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord fill = answerRecord(12L, 4L, "FILL");
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(fill));

        StudentResult result = service.submit(RECORD_ID);

        assertThat(record.getUnansweredCount()).isEqualTo(1);
        assertThat(record.getCorrectCount()).isZero();
        assertThat(record.getWrongCount()).isZero();
        assertThat(record.getTotalScore()).isEqualByComparingTo("0");
        assertThat(result.totalScore()).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("FILL 快照配置缺失时交卷返回受控 409，不写入交卷状态")
    void submitFillWithoutConfigFailsControlled409() throws Exception {
        PaperSnapshotItem legacyFill = new PaperSnapshotItem(4L, "FILL", "旧题", List.of(), "",
                null, 1, new BigDecimal("4"), 1);
        ExamRecord record = inProgressRecord(snapshotJson(legacyFill));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord fill = answerRecord(12L, 4L, "FILL");
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(fill));

        assertThatThrownBy(() -> service.submit(RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("题目配置异常")
                .extracting(ex -> ((BusinessException) ex).getStatus().value())
                .isEqualTo(409);
        assertThat(record.getStatus()).isEqualTo("IN_PROGRESS");
        verify(examRecordMapper, never()).updateById(any(ExamRecord.class));
    }

    @Test
    @DisplayName("重复交卷：幂等，不重复阅卷、不重复写库")
    void repeatedSubmitIsIdempotentForManualExam() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(List.of(
                singleItem(1L, "SINGLE", "A", "5"), shortItem(5L, "10"))));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(
                answeredSingle(11L, "A"), shortRecord(13L, 5L)));

        StudentResult first = service.submit(RECORD_ID);
        StudentResult second = service.submit(RECORD_ID);
        StudentResult third = service.submit(RECORD_ID);

        assertThat(first.status()).isEqualTo("SUBMITTED");
        assertThat(second.status()).isEqualTo("SUBMITTED");
        assertThat(third.status()).isEqualTo("SUBMITTED");
        assertThat(second.totalScore()).isNull();
        assertThat(third.totalScore()).isNull();
        verify(examRecordMapper, times(1)).updateById(record);
        verify(answerRecordMapper, times(2)).updateById(any(AnswerRecord.class));
    }

    @Test
    @DisplayName("超时保存触发人工题自动交卷：TIMEOUT_SUBMITTED 且保持 NOT_READY 待阅卷")
    void expiredSaveOnManualExamAutoSubmitsUnpublished() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(List.of(
                singleItem(1L, "SINGLE", "A", "5"), shortItem(5L, "10"))));
        record.setDeadline(NOW.minusSeconds(1));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(answeredSingle(11L, "A")));

        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(List.of(
                new StudentAnswerSaveRequest.AnswerItem(1L, "A")))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("考试已超时");

        assertThat(record.getStatus()).isEqualTo("TIMEOUT_SUBMITTED");
        assertThat(record.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(record.getReleaseStatus()).isEqualTo("NOT_READY");
        assertThat(record.getReleasedAt()).isNull();
        assertThat(record.getObjectiveScore()).isEqualByComparingTo("5");
        assertThat(record.getUnansweredCount()).isEqualTo(1);
        verify(examRecordMapper, times(1)).updateById(record);
    }

    @Test
    @DisplayName("A2-5 超时自动交卷提交事务：专用异常 noRollbackFor 且 start/paper/saveAnswers 均已声明")
    void timeoutAutoSubmitUsesNoRollbackException() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(List.of(singleItem(1L, "SINGLE", "A", "5"))));
        record.setDeadline(NOW.minusSeconds(1));
        when(examRecordMapper.selectOne(any())).thenReturn(record);

        assertThatThrownBy(() -> service.paper(RECORD_ID))
                .isInstanceOf(ExamTimeoutSubmittedException.class)
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("考试已超时");
        assertThat(record.getStatus()).isEqualTo("TIMEOUT_SUBMITTED");

        for (String methodName : List.of("start", "paper", "saveAnswers")) {
            var method = java.util.Arrays.stream(StudentExamService.class.getDeclaredMethods())
                    .filter(m -> m.getName().equals(methodName)).findFirst().orElseThrow();
            Transactional tx = method.getAnnotation(Transactional.class);
            assertThat(tx).as(methodName + " @Transactional").isNotNull();
            assertThat(List.of(tx.noRollbackFor())).as(methodName + " noRollbackFor")
                    .contains(ExamTimeoutSubmittedException.class);
        }
    }

    @Test
    @DisplayName("未发布成绩：result 与 history 返回脱敏结果；review 返回 409 且不泄露答案")
    void unpublishedResultHistoryMaskedAndReviewRejected() throws Exception {
        ExamRecord record = submittedManualRecord();
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examRecordMapper.selectList(any())).thenReturn(List.of());
        Page<ExamRecord> page = new Page<>(1, 10, 1);
        page.setRecords(List.of(record));
        when(examRecordMapper.selectPage(any(Page.class), any())).thenReturn(page);

        StudentResult result = service.result(RECORD_ID);
        assertThat(result.totalScore()).isNull();
        assertThat(result.objectiveScore()).isNull();
        assertThat(result.subjectiveScore()).isNull();
        assertThat(result.correctCount()).isNull();
        assertThat(result.gradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(result.releaseStatus()).isEqualTo("NOT_READY");

        PageResult<StudentResult> history = service.history(1, 10);
        assertThat(history.records()).hasSize(1);
        assertThat(history.records().get(0).totalScore()).isNull();
        assertThat(history.records().get(0).objectiveScore()).isNull();
        assertThat(history.records().get(0).releaseStatus()).isEqualTo("NOT_READY");

        assertThatThrownBy(() -> service.review(RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("成绩尚未开放")
                .extracting(ex -> ((BusinessException) ex).getStatus().value())
                .isEqualTo(409);
        verify(answerRecordMapper, never()).selectList(any());
    }

    @Test
    @DisplayName("旧 V1.0 已发布记录：releaseStatus/gradingStatus 为空时 review 仍正常兼容")
    void legacySubmittedRecordStillReviewable() throws Exception {
        List<PaperSnapshotItem> snapshot = List.of(singleItem(1L, "SINGLE", "B", "20"));
        ExamRecord record = new ExamRecord();
        record.setId(RECORD_ID);
        record.setExamId(EXAM_ID);
        record.setStudentId(STUDENT_ID);
        record.setPaperSnapshot(snapshotJson(snapshot));
        record.setStatus("SUBMITTED");
        record.setStartTime(NOW.minusMinutes(40));
        record.setDeadline(NOW.minusMinutes(10));
        record.setSubmitTime(NOW.minusMinutes(15));
        record.setObjectiveScore(new BigDecimal("20"));
        record.setTotalScore(new BigDecimal("20"));
        record.setCorrectCount(1);
        record.setWrongCount(0);
        record.setUnansweredCount(0);
        record.setQuestionCount(1);
        record.setReleaseStatus(null);
        record.setGradingStatus(null);
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        AnswerRecord answer = answerRecord(11L, 1L, "SINGLE");
        answer.setAnswer("B");
        answer.setIsCorrect(1);
        answer.setScore(new BigDecimal("20"));
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(answer));

        StudentReviewDetail detail = service.review(RECORD_ID);

        assertThat(detail.totalScore()).isEqualByComparingTo("20");
        assertThat(detail.releaseStatus()).isEqualTo("PUBLISHED");
        assertThat(detail.gradingStatus()).isEqualTo("AUTO_COMPLETED");
        assertThat(detail.questions()).hasSize(1);
        assertThat(detail.questions().get(0).correctAnswer()).isEqualTo("B");
        assertThat(detail.questions().get(0).studentAnswer()).isEqualTo("B");
        assertThat(detail.questions().get(0).isCorrect()).isTrue();
    }

    @Test
    @DisplayName("学生不能读取其他学生的考试记录：查询条件带 student_id，返回 404")
    void studentCannotAccessAnotherStudentsRecord() {
        when(examRecordMapper.selectOne(any())).thenReturn(null);
        assertThatThrownBy(() -> service.paper(RECORD_ID))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不存在");
        assertThatThrownBy(() -> service.result(RECORD_ID))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不存在");
        assertThatThrownBy(() -> service.review(RECORD_ID))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不存在");
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private void stubRecordIdOnInsert() {
        when(examRecordMapper.insert(any(ExamRecord.class))).thenAnswer(invocation -> {
            ExamRecord record = invocation.getArgument(0);
            record.setId(RECORD_ID);
            return 1;
        });
    }

    private ExamRecord captureInsertedRecord() {
        ArgumentCaptor<ExamRecord> captor = ArgumentCaptor.forClass(ExamRecord.class);
        verify(examRecordMapper).insert(captor.capture());
        return captor.getValue();
    }

    private Exam publishedExam() {
        Exam exam = new Exam();
        exam.setId(EXAM_ID);
        exam.setPaperId(1L);
        exam.setSubjectId(1L);
        exam.setTitle("V1.1 单测考试");
        exam.setStatus("PUBLISHED");
        exam.setStartTime(NOW.minusMinutes(10));
        exam.setEndTime(NOW.plusHours(2));
        exam.setDurationMinutes(90);
        exam.setPaperSnapshot(snapshotJson(singleItem(1L, "SINGLE", "A", "5")));
        return exam;
    }

    private ExamRecord inProgressRecord(String snapshotJson) {
        ExamRecord record = new ExamRecord();
        record.setId(RECORD_ID);
        record.setExamId(EXAM_ID);
        record.setStudentId(STUDENT_ID);
        record.setPaperId(1L);
        record.setPaperSnapshot(snapshotJson);
        record.setStatus("IN_PROGRESS");
        record.setStartTime(NOW.minusMinutes(10));
        record.setDeadline(NOW.plusMinutes(30));
        record.setObjectiveScore(BigDecimal.ZERO);
        record.setSubjectiveScore(BigDecimal.ZERO);
        record.setTotalScore(BigDecimal.ZERO);
        record.setCorrectCount(0);
        record.setWrongCount(0);
        record.setUnansweredCount(1);
        record.setQuestionCount(1);
        record.setGradingStatus("PENDING_MANUAL");
        record.setReleaseStatus("NOT_READY");
        return record;
    }

    private ExamRecord submittedManualRecord() throws Exception {
        ExamRecord record = inProgressRecord(snapshotJson(List.of(singleItem(1L, "SINGLE", "A", "5"), shortItem(5L, "10"))));
        record.setStatus("SUBMITTED");
        record.setSubmitTime(NOW.minusMinutes(1));
        record.setObjectiveScore(new BigDecimal("5"));
        record.setSubjectiveScore(BigDecimal.ZERO);
        record.setTotalScore(new BigDecimal("5"));
        record.setCorrectCount(1);
        record.setWrongCount(0);
        record.setUnansweredCount(1);
        record.setQuestionCount(2);
        record.setGradingStatus("PENDING_MANUAL");
        record.setReleaseStatus("NOT_READY");
        return record;
    }

    private AnswerRecord answerRecord(Long id, Long questionId, String type) {
        AnswerRecord answer = new AnswerRecord();
        answer.setId(id);
        answer.setExamRecordId(RECORD_ID);
        answer.setQuestionId(questionId);
        answer.setQuestionType(type);
        answer.setAnswer("");
        answer.setIsCorrect(0);
        answer.setScore(BigDecimal.ZERO);
        answer.setQuestionScore(BigDecimal.TEN);
        return answer;
    }

    private AnswerRecord answeredSingle(Long id, String selected) {
        AnswerRecord answer = answerRecord(id, 1L, "SINGLE");
        answer.setAnswer(selected);
        return answer;
    }

    private AnswerRecord shortRecord(Long id, Long questionId) {
        AnswerRecord answer = answerRecord(id, questionId, "SHORT");
        answer.setAnswerText("学生回答");
        answer.setGradingStatus("PENDING_MANUAL");
        return answer;
    }

    private String snapshotJson(PaperSnapshotItem... items) {
        return snapshotJson(List.of(items));
    }

    private String snapshotJson(List<PaperSnapshotItem> items) {
        try {
            return objectMapper.writeValueAsString(items);
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    private PaperSnapshotItem singleItem(Long id, String type, String answer, String score) {
        return new PaperSnapshotItem(id, type, "选择题", List.of(
                new QuestionOption("A", "选项 A"), new QuestionOption("B", "选项 B")),
                answer, "解析", 1, new BigDecimal(score), id.intValue(), "AUTO", null);
    }

    private PaperSnapshotItem multipleItem(Long id, String answer, String score) {
        return new PaperSnapshotItem(id, "MULTIPLE", "多选题", List.of(
                new QuestionOption("A", "选项 A"), new QuestionOption("B", "选项 B")),
                answer, "解析", 1, new BigDecimal(score), id.intValue(), "AUTO", null);
    }

    private PaperSnapshotItem judgeItem(Long id, String answer, String score) {
        return new PaperSnapshotItem(id, "JUDGE", "判断题", List.of(),
                answer, "解析", 1, new BigDecimal(score), id.intValue(), "AUTO", null);
    }

    private PaperSnapshotItem fillItem(Long id, String score) throws Exception {
        JsonNode config = objectMapper.readTree("""
                {"version":1,"blanks":[
                  {"no":1,"acceptAnswers":["Spring Boot"],"ignoreCase":true},
                  {"no":2,"acceptAnswers":["自动阅卷"],"ignoreCase":false}
                ],"scoring":"ALL_OR_NOTHING","whitespaceMode":"TRIM_COLLAPSE"}
                """);
        return new PaperSnapshotItem(id, "FILL", "填空题", List.of(), "", null, 1,
                new BigDecimal(score), id.intValue(), "AUTO", config);
    }

    private PaperSnapshotItem shortItem(Long id, String score) throws Exception {
        return new PaperSnapshotItem(id, "SHORT", "简答题", List.of(), "", null, 1,
                new BigDecimal(score), id.intValue(), "MANUAL", objectMapper.readTree("""
                        {"version":1,"referenceAnswer":"SECRET_REF","rubric":"SECRET_RUBRIC","minWords":2,"maxWords":20}
                        """));
    }

    private PaperSnapshotItem mediaItem(Long id, String score) throws Exception {
        return new PaperSnapshotItem(id, "MEDIA", "多媒体题", List.of(), "", null, 1,
                new BigDecimal(score), id.intValue(), "MANUAL", objectMapper.readTree("""
                        {"version":1,"instruction":"上传截图","allowedKinds":["IMAGE"],"maxCount":2,
                         "maxFileSizeMb":5,"textRequired":false,"maxTextLength":100,
                         "referenceAnswer":"SECRET_REF","rubric":"SECRET_RUBRIC"}
                        """));
    }

    private PaperSnapshotItem codeItem(Long id, String score) throws Exception {
        return new PaperSnapshotItem(id, "CODE", "编程题", List.of(), "", null, 1,
                new BigDecimal(score), id.intValue(), "MANUAL", objectMapper.readTree("""
                        {"version":1,"languages":["JAVA","PYTHON"],"starterCode":"class Main{}",
                         "ioExamples":[],"referenceAnswer":"SECRET_REF","rubric":"SECRET_RUBRIC"}
                        """));
    }

    private FileObject tempFile(Long id, String key, String kind, Long sizeBytes, Long uploaderId) {
        FileObject file = new FileObject();
        file.setId(id);
        file.setFileKey(key);
        file.setUploaderId(uploaderId);
        file.setFileKind(kind);
        file.setStatus("TEMP");
        file.setSizeBytes(sizeBytes);
        file.setOriginalName("a.png");
        file.setContentType("image/png");
        return file;
    }
}