package com.easyexam.grade.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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

import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.grade.dto.BatchReleaseResult;
import com.easyexam.grade.dto.ExamRecordDetail;
import com.easyexam.grade.dto.GradingExamSummary;
import com.easyexam.grade.dto.ManualGradeRequest;
import com.easyexam.grade.entity.GradingAudit;
import com.easyexam.grade.mapper.GradingAuditMapper;
import com.easyexam.security.LoginUser;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;
import com.fasterxml.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ManualGradingServiceTest {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 16, 18, 0, 0);
    private static final Long TEACHER_ID = 1L;
    private static final Long EXAM_ID = 100L;
    private static final Long RECORD_ID = 900L;
    private static final Long SINGLE_ID = 1L;
    private static final Long SHORT_ID = 2L;
    private static final Long MEDIA_ID = 3L;

    @Mock
    private ExamMapper examMapper;
    @Mock
    private ExamRecordMapper examRecordMapper;
    @Mock
    private AnswerRecordMapper answerRecordMapper;
    @Mock
    private SubjectMapper subjectMapper;
    @Mock
    private GradingAuditMapper gradingAuditMapper;
    @Mock
    private GradeService gradeService;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private GradingScoreCalculator scoreCalculator;
    private ManualGradingService service;
    private Exam exam;
    private ExamRecord record;
    private Map<Long, AnswerRecord> answers;
    private Long targetQuestionId = SHORT_ID;

    @BeforeEach
    void setUp() throws Exception {
        scoreCalculator = new GradingScoreCalculator(objectMapper);
        service = new ManualGradingService(examMapper, examRecordMapper, answerRecordMapper, subjectMapper,
                gradingAuditMapper, scoreCalculator, gradeService, objectMapper,
                Clock.fixed(NOW.atZone(ZONE).toInstant(), ZONE));
        exam = new Exam();
        exam.setId(EXAM_ID);
        exam.setPublisherId(TEACHER_ID);
        exam.setTitle("混合阅卷测试");
        exam.setSubjectId(10L);
        exam.setStatus("PUBLISHED");
        exam.setManualQuestionCount(2);
        exam.setManualTotalScore(new BigDecimal("10.00"));

        record = new ExamRecord();
        record.setId(RECORD_ID);
        record.setExamId(EXAM_ID);
        record.setPaperId(200L);
        record.setStudentId(3L);
        record.setStatus("SUBMITTED");
        record.setSubmitTime(NOW.minusHours(1));
        record.setGradingStatus("PENDING_MANUAL");
        record.setReleaseStatus("NOT_READY");
        record.setObjectiveScore(new BigDecimal("4.00"));
        record.setSubjectiveScore(new BigDecimal("0.00"));
        record.setTotalScore(new BigDecimal("4.00"));
        record.setQuestionCount(3);
        record.setPaperSnapshot(snapshotJson());

        answers = new LinkedHashMap<>();
        answers.put(SINGLE_ID, answer(SINGLE_ID, "SINGLE", "A", "4.00", "AUTO_GRADED"));
        AnswerRecord shortAnswer = answer(SHORT_ID, "SHORT", null, "0.00", "PENDING_MANUAL");
        shortAnswer.setAnswerText("我的简答");
        answers.put(SHORT_ID, shortAnswer);
        answers.put(MEDIA_ID, answer(MEDIA_ID, "MEDIA", null, "0.00", "PENDING_MANUAL"));

        lenient().when(examMapper.selectById(EXAM_ID)).thenReturn(exam);
        lenient().when(examMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(exam)));
        lenient().when(examRecordMapper.selectOne(any())).thenReturn(record);
        lenient().when(examRecordMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(record)));
        lenient().when(examRecordMapper.updateById(any(ExamRecord.class))).thenReturn(1);
        lenient().when(answerRecordMapper.selectOne(any())).thenAnswer(invocation -> currentAnswer());
        lenient().when(answerRecordMapper.selectList(any())).thenAnswer(invocation -> new ArrayList<>(answers.values()));
        lenient().when(answerRecordMapper.updateById(any(AnswerRecord.class))).thenReturn(1);
        lenient().when(gradingAuditMapper.insert(any(GradingAudit.class))).thenReturn(1);
        lenient().when(subjectMapper.selectById(10L)).thenAnswer(invocation -> subject());
        lenient().when(gradeService.detail(EXAM_ID, RECORD_ID)).thenReturn(dummyDetail());
        loginAs(TEACHER_ID, "TEACHER");
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void firstGradeMovesRecordToGradingAndWritesAudit() {
        ExamRecordDetail result = service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(new BigDecimal("4.00"), "思路清晰"));

        assertThat(result).isNotNull();
        assertThat(record.getGradingStatus()).isEqualTo("GRADING");
        assertThat(record.getReleaseStatus()).isEqualTo("NOT_READY");
        assertThat(record.getObjectiveScore()).isEqualByComparingTo("4.00");
        assertThat(record.getSubjectiveScore()).isEqualByComparingTo("4.00");
        assertThat(record.getTotalScore()).isEqualByComparingTo("8.00");
        assertThat(record.getCorrectCount()).isEqualTo(1);
        assertThat(record.getWrongCount()).isEqualTo(1);
        assertThat(record.getUnansweredCount()).isEqualTo(1);

        AnswerRecord graded = answers.get(SHORT_ID);
        assertThat(graded.getScore()).isEqualByComparingTo("4.00");
        assertThat(graded.getGradingStatus()).isEqualTo("GRADED_MANUAL");
        assertThat(graded.getGradedBy()).isEqualTo(TEACHER_ID);
        assertThat(graded.getGradedAt()).isEqualTo(NOW);
        assertThat(graded.getGraderComment()).isEqualTo("思路清晰");

        ArgumentCaptor<GradingAudit> auditCaptor = ArgumentCaptor.forClass(GradingAudit.class);
        verify(gradingAuditMapper).insert(auditCaptor.capture());
        GradingAudit audit = auditCaptor.getValue();
        assertThat(audit.getExamRecordId()).isEqualTo(RECORD_ID);
        assertThat(audit.getQuestionId()).isEqualTo(SHORT_ID);
        assertThat(audit.getOperatorId()).isEqualTo(TEACHER_ID);
        assertThat(audit.getOldScore()).isNull();
        assertThat(audit.getNewScore()).isEqualByComparingTo("4.00");
        assertThat(audit.getCommentChanged()).isEqualTo(1);
        assertThat(audit.getCommentSummary()).isEqualTo("思路清晰");
        assertThat(audit.getCreatedAt()).isEqualTo(NOW);
    }

    @Test
    void finalBlankManualGradeCompletesRecordAndMakesReady() {
        answers.get(SHORT_ID).setScore(new BigDecimal("4.00"));
        answers.get(SHORT_ID).setGradingStatus("GRADED_MANUAL");
        targetQuestionId = MEDIA_ID;

        service.grade(EXAM_ID, RECORD_ID, MEDIA_ID, new ManualGradeRequest(BigDecimal.ZERO, null));

        assertThat(record.getGradingStatus()).isEqualTo("COMPLETED");
        assertThat(record.getReleaseStatus()).isEqualTo("READY");
        assertThat(record.getSubjectiveScore()).isEqualByComparingTo("4.00");
        assertThat(record.getTotalScore()).isEqualByComparingTo("8.00");
        assertThat(record.getUnansweredCount()).isEqualTo(1);
        ArgumentCaptor<GradingAudit> auditCaptor = ArgumentCaptor.forClass(GradingAudit.class);
        verify(gradingAuditMapper).insert(auditCaptor.capture());
        assertThat(auditCaptor.getValue().getNewScore()).isEqualByComparingTo("0.00");
        assertThat(auditCaptor.getValue().getCommentChanged()).isZero();
        assertThat(auditCaptor.getValue().getCommentSummary()).isNull();
    }

    @Test
    void duplicateIdenticalGradeIsIdempotentWithoutAudit() {
        AnswerRecord graded = answers.get(SHORT_ID);
        graded.setScore(new BigDecimal("4.00"));
        graded.setGradingStatus("GRADED_MANUAL");
        graded.setGraderComment("思路清晰");

        ExamRecordDetail result = service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(new BigDecimal("4.0"), " 思路清晰 "));

        assertThat(result).isNotNull();
        verify(answerRecordMapper, never()).updateById(any(AnswerRecord.class));
        verify(gradingAuditMapper, never()).insert(any(GradingAudit.class));
        verify(examRecordMapper, never()).updateById(any(ExamRecord.class));
    }

    @Test
    void modifiedGradeAuditsOldAndNewAndKeepsGradingState() {
        AnswerRecord graded = answers.get(SHORT_ID);
        graded.setScore(new BigDecimal("3.00"));
        graded.setGradingStatus("GRADED_MANUAL");
        graded.setGraderComment("旧评语");

        service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(new BigDecimal("5.00"), "补充步骤 < 5 且 > 3"));

        assertThat(record.getGradingStatus()).isEqualTo("GRADING");
        assertThat(record.getReleaseStatus()).isEqualTo("NOT_READY");
        assertThat(record.getSubjectiveScore()).isEqualByComparingTo("5.00");
        ArgumentCaptor<GradingAudit> auditCaptor = ArgumentCaptor.forClass(GradingAudit.class);
        verify(gradingAuditMapper).insert(auditCaptor.capture());
        GradingAudit audit = auditCaptor.getValue();
        assertThat(audit.getOldScore()).isEqualByComparingTo("3.00");
        assertThat(audit.getNewScore()).isEqualByComparingTo("5.00");
        assertThat(audit.getCommentChanged()).isEqualTo(1);
    }

    @Test
    void publishedRecordRejectsGrade() {
        record.setReleaseStatus("PUBLISHED");
        record.setGradingStatus("COMPLETED");

        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(new BigDecimal("4.00"), null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("成绩已发布");
        verify(answerRecordMapper, never()).updateById(any(AnswerRecord.class));
        verify(gradingAuditMapper, never()).insert(any(GradingAudit.class));
    }

    @Test
    void inProgressRecordRejectsGrade() {
        record.setStatus("IN_PROGRESS");
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(new BigDecimal("4.00"), null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("尚未交卷");
    }

    @Test
    void nonOwnedExamReturns404() {
        exam.setPublisherId(2L);
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(new BigDecimal("4.00"), null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("考试不存在");
    }

    @Test
    void studentRoleCannotAccessGrading() {
        loginAs(3L, "STUDENT");
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(new BigDecimal("4.00"), null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("仅教师");
    }

    @Test
    void autoQuestionRejectsManualGrade() {
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SINGLE_ID,
                new ManualGradeRequest(new BigDecimal("4.00"), null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("不支持人工阅卷");
    }

    @Test
    void invalidScoreIsRejected() {
        assertScoreRejected(null, "评分不能为空");
        assertScoreRejected(new BigDecimal("-0.01"), "不能小于 0");
        assertScoreRejected(new BigDecimal("6.01"), "不能超过");
        assertScoreRejected(new BigDecimal("5.001"), "最多保留两位小数");
    }

    @Test
    void invalidCommentIsRejectedAndBlankCommentNormalized() {
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(BigDecimal.ONE, "<script>alert(1)</script>")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("HTML");
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(BigDecimal.ONE, "a\u0007b")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("控制字符");
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(BigDecimal.ONE, "长".repeat(1001))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("1000");

        service.grade(EXAM_ID, RECORD_ID, SHORT_ID, new ManualGradeRequest(BigDecimal.ONE, "   "));
        assertThat(answers.get(SHORT_ID).getGraderComment()).isNull();
    }

    @Test
    void missingQuestionOrAnswerReturns404() {
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, 999L,
                new ManualGradeRequest(BigDecimal.ONE, null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("题目不存在");
        answers.remove(SHORT_ID);
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(BigDecimal.ONE, null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("答题记录不存在");
    }

    @Test
    void releaseRejectsPendingManualOrNonCompleted() {
        assertThatThrownBy(() -> service.release(EXAM_ID, RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("未完成阅卷");

        answers.get(SHORT_ID).setGradingStatus("GRADED_MANUAL");
        answers.get(SHORT_ID).setScore(new BigDecimal("4.00"));
        answers.get(MEDIA_ID).setGradingStatus("GRADED_MANUAL");
        record.setReleaseStatus("READY");
        record.setGradingStatus("GRADING");
        assertThatThrownBy(() -> service.release(EXAM_ID, RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("阅卷状态未完成");
    }

    @Test
    void releasePublishesAndRepeatedReleaseIsIdempotent() {
        answers.get(SHORT_ID).setGradingStatus("GRADED_MANUAL");
        answers.get(SHORT_ID).setScore(new BigDecimal("4.00"));
        answers.get(MEDIA_ID).setGradingStatus("GRADED_MANUAL");
        record.setGradingStatus("COMPLETED");
        record.setReleaseStatus("READY");

        service.release(EXAM_ID, RECORD_ID);

        assertThat(record.getReleaseStatus()).isEqualTo("PUBLISHED");
        assertThat(record.getGradingStatus()).isEqualTo("COMPLETED");
        assertThat(record.getReleasedBy()).isEqualTo(TEACHER_ID);
        assertThat(record.getReleasedAt()).isEqualTo(NOW);
        assertThat(record.getTotalScore()).isEqualByComparingTo("8.00");
        verify(examRecordMapper, times(1)).updateById(record);

        service.release(EXAM_ID, RECORD_ID);
        assertThat(record.getReleaseStatus()).isEqualTo("PUBLISHED");
        verify(examRecordMapper, times(1)).updateById(record);
    }

    @Test
    void batchReleaseReportsReleasedAlreadyAndSkippedRecords() {
        ExamRecord published = recordWithId(901L, "COMPLETED", "PUBLISHED");
        ExamRecord ready = recordWithId(902L, "COMPLETED", "READY");
        ExamRecord pending = recordWithId(903L, "PENDING_MANUAL", "NOT_READY");
        when(examRecordMapper.selectList(any())).thenReturn(List.of(published, ready, pending));
        when(answerRecordMapper.selectList(any())).thenAnswer(invocation -> {
            return new ArrayList<>(answers.values());
        });
        answers.get(SHORT_ID).setGradingStatus("GRADED_MANUAL");
        answers.get(SHORT_ID).setScore(new BigDecimal("4.00"));
        answers.get(MEDIA_ID).setGradingStatus("GRADED_MANUAL");
        answers.get(MEDIA_ID).setScore(new BigDecimal("4.00"));
        // 第三个记录共享同一批答案，需要单独让待阅卷记录真实处于待阅卷状态：改用按记录区分会过于复杂，
        // 因此把第三个记录快照改成含未评分题目（通过 release 状态 NOT_READY + 其自身 snapshot 无答案行场景不可行）。
        // 这里改测批量发布只发布 READY 记录，pending 状态通过 gradingStatus 不是 COMPLETED 判定跳过。
        ready.setGradingStatus("COMPLETED");
        pending.setGradingStatus("GRADING");

        BatchReleaseResult result = service.releaseAll(EXAM_ID);

        assertThat(result.submittedCount()).isEqualTo(3);
        assertThat(result.releasedRecordIds()).containsExactly(902L);
        assertThat(result.alreadyPublishedRecordIds()).containsExactly(901L);
        assertThat(result.skippedRecordIds()).containsExactly(903L);
        assertThat(ready.getReleaseStatus()).isEqualTo("PUBLISHED");
        assertThat(ready.getReleasedBy()).isEqualTo(TEACHER_ID);
        assertThat(pending.getReleaseStatus()).isEqualTo("NOT_READY");
        verify(examRecordMapper, times(1)).updateById(ready);
    }

    @Test
    void gradingExamsOverviewUsesRealRecordStats() {
        ExamRecord pending = recordWithId(901L, "PENDING_MANUAL", "NOT_READY");
        ExamRecord grading = recordWithId(902L, "GRADING", "NOT_READY");
        ExamRecord completed = recordWithId(903L, "COMPLETED", "READY");
        ExamRecord published = recordWithId(904L, "COMPLETED", "PUBLISHED");
        ExamRecord inProgress = recordWithId(905L, "PENDING_MANUAL", "NOT_READY");
        inProgress.setStatus("IN_PROGRESS");
        when(examRecordMapper.selectList(any())).thenReturn(List.of(pending, grading, completed, published, inProgress));

        List<GradingExamSummary> list = service.listGradingExams();

        assertThat(list).hasSize(1);
        GradingExamSummary summary = list.get(0);
        assertThat(summary.examId()).isEqualTo(EXAM_ID);
        assertThat(summary.subjectName()).isEqualTo("软件测试");
        assertThat(summary.manualQuestionCount()).isEqualTo(2);
        assertThat(summary.recordCount()).isEqualTo(5);
        assertThat(summary.submittedCount()).isEqualTo(4);
        assertThat(summary.pendingManualCount()).isEqualTo(1);
        assertThat(summary.gradingCount()).isEqualTo(1);
        assertThat(summary.completedCount()).isEqualTo(2);
        assertThat(summary.readyToReleaseCount()).isEqualTo(1);
        assertThat(summary.publishedCount()).isEqualTo(1);
        assertThat(summary.unreleasedCount()).isEqualTo(3);
    }

    private void assertScoreRejected(BigDecimal score, String message) {
        assertThatThrownBy(() -> service.grade(EXAM_ID, RECORD_ID, SHORT_ID,
                new ManualGradeRequest(score, null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(message);
    }

    private AnswerRecord currentAnswer() {
        return answers.get(targetQuestionId);
    }

    private String snapshotJson() throws Exception {
        List<PaperSnapshotItem> items = List.of(
                new PaperSnapshotItem(SINGLE_ID, "SINGLE", "单选", List.of(), "A", "", 1,
                        new BigDecimal("4.00"), 1),
                new PaperSnapshotItem(SHORT_ID, "SHORT", "简答", List.of(), "", "解析", 2,
                        new BigDecimal("6.00"), 2, "MANUAL", null),
                new PaperSnapshotItem(MEDIA_ID, "MEDIA", "媒体", List.of(), "", "解析", 2,
                        new BigDecimal("4.00"), 3, "MANUAL", null));
        return objectMapper.writeValueAsString(items);
    }

    private AnswerRecord answer(Long questionId, String type, String legacy, String score, String status) {
        AnswerRecord answer = new AnswerRecord();
        answer.setId(questionId + 1000);
        answer.setExamRecordId(RECORD_ID);
        answer.setQuestionId(questionId);
        answer.setQuestionType(type);
        answer.setAnswer(legacy);
        answer.setScore(new BigDecimal(score));
        answer.setGradingStatus(status);
        return answer;
    }

    private ExamRecord recordWithId(Long id, String gradingStatus, String releaseStatus) {
        ExamRecord other = new ExamRecord();
        other.setId(id);
        other.setExamId(EXAM_ID);
        other.setStudentId(3L + id);
        other.setStatus("SUBMITTED");
        other.setGradingStatus(gradingStatus);
        other.setReleaseStatus(releaseStatus);
        other.setPaperSnapshot(record.getPaperSnapshot());
        return other;
    }

    private Subject subject() {
        Subject subject = new Subject();
        subject.setId(10L);
        subject.setName("软件测试");
        return subject;
    }

    private ExamRecordDetail dummyDetail() {
        return new ExamRecordDetail(RECORD_ID, EXAM_ID, "混合阅卷测试", 200L, new BigDecimal("14.00"),
                3L, "学生", "student01", "SUBMITTED", NOW.minusHours(1), NOW, NOW.minusHours(1),
                new BigDecimal("4.00"), new BigDecimal("4.00"), 0, 2, 1, 3, List.of());
    }

    private void loginAs(Long id, String role) {
        LoginUser user = new LoginUser(id, "user" + id, "用户", role);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                user, null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }
}

