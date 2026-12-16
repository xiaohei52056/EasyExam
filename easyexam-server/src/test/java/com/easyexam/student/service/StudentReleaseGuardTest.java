package com.easyexam.student.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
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
import com.easyexam.file.service.FileStorageService;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.question.domain.AnswerConfigValidator;
import com.easyexam.security.LoginUser;
import com.easyexam.student.dto.StudentResult;
import com.easyexam.student.dto.StudentReviewDetail;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.mapper.SubjectMapper;
import com.fasterxml.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class StudentReleaseGuardTest {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 16, 18, 0, 0);
    private static final Long STUDENT_ID = 3L;
    private static final Long EXAM_ID = 100L;
    private static final Long RECORD_ID = 900L;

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
    private StudentExamService service;

    @BeforeEach
    void setUp() {
        StudentQuestionConfigService configService = new StudentQuestionConfigService(
                objectMapper, new AnswerConfigValidator(objectMapper));
        service = new StudentExamService(examMapper, paperMapper, subjectMapper, examRecordMapper,
                answerRecordMapper, fileStorageService, configService, objectMapper,
                Clock.fixed(NOW.atZone(ZONE).toInstant(), ZONE));
        lenient().when(fileStorageService.listAttachmentsForExamRecord(any())).thenReturn(List.of());
        lenient().when(fileStorageService.listAttachmentsForAnswer(any())).thenReturn(List.of());
        loginAs(STUDENT_ID, "STUDENT");
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void completedButUnpublishedManualRecordMasksScoresAndReview() throws Exception {
        ExamRecord record = manualRecord("COMPLETED", "READY");
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam());

        StudentResult result = service.result(RECORD_ID);

        assertThat(result.objectiveScore()).isNull();
        assertThat(result.subjectiveScore()).isNull();
        assertThat(result.totalScore()).isNull();
        assertThat(result.correctCount()).isNull();
        assertThat(result.wrongCount()).isNull();
        assertThat(result.unansweredCount()).isNull();
        assertThat(result.gradingStatus()).isEqualTo("COMPLETED");
        assertThat(result.releaseStatus()).isEqualTo("READY");

        assertThatThrownBy(() -> service.review(RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(409);
        verifyNoInteractions(answerRecordMapper);
    }

    @Test
    void inconsistentPublishedButPendingManualRecordStillMaskedAndReviewBlocked() throws Exception {
        ExamRecord record = manualRecord("PENDING_MANUAL", "PUBLISHED");
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam());

        StudentResult result = service.result(RECORD_ID);

        assertThat(result.objectiveScore()).isNull();
        assertThat(result.subjectiveScore()).isNull();
        assertThat(result.totalScore()).isNull();
        assertThatThrownBy(() -> service.review(RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(409);
        verifyNoInteractions(answerRecordMapper);
    }

    @Test
    void publishedCompletedManualRecordShowsScoresAndReview() throws Exception {
        ExamRecord record = manualRecord("COMPLETED", "PUBLISHED");
        record.setReleasedAt(NOW.minusMinutes(5));
        record.setReleasedBy(1L);
        AnswerRecord shortAnswer = new AnswerRecord();
        shortAnswer.setExamRecordId(RECORD_ID);
        shortAnswer.setQuestionId(2L);
        shortAnswer.setQuestionType("SHORT");
        shortAnswer.setAnswerText("人工题作答");
        shortAnswer.setScore(new BigDecimal("5.00"));
        shortAnswer.setIsCorrect(0);
        shortAnswer.setGradingStatus("GRADED_MANUAL");
        shortAnswer.setGraderComment("条理清楚");
        shortAnswer.setGradedBy(1L);
        shortAnswer.setGradedAt(NOW.minusMinutes(10));
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam());
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(shortAnswer));

        StudentResult result = service.result(RECORD_ID);
        assertThat(result.objectiveScore()).isEqualByComparingTo("10.00");
        assertThat(result.subjectiveScore()).isEqualByComparingTo("5.00");
        assertThat(result.totalScore()).isEqualByComparingTo("15.00");
        assertThat(result.releaseStatus()).isEqualTo("PUBLISHED");

        StudentReviewDetail review = service.review(RECORD_ID);
        assertThat(review.questions()).hasSize(2);
        assertThat(review.questions().get(1).studentAnswer()).isEqualTo("人工题作答");
        assertThat(review.questions().get(1).graderComment()).isEqualTo("条理清楚");
        assertThat(review.questions().get(1).earnedScore()).isEqualByComparingTo("5.00");
    }

    private ExamRecord manualRecord(String gradingStatus, String releaseStatus) throws Exception {
        ExamRecord record = new ExamRecord();
        record.setId(RECORD_ID);
        record.setExamId(EXAM_ID);
        record.setStudentId(STUDENT_ID);
        record.setStatus("SUBMITTED");
        record.setSubmitTime(NOW.minusHours(1));
        record.setObjectiveScore(new BigDecimal("10.00"));
        record.setSubjectiveScore(new BigDecimal("5.00"));
        record.setTotalScore(new BigDecimal("15.00"));
        record.setCorrectCount(1);
        record.setWrongCount(1);
        record.setUnansweredCount(0);
        record.setQuestionCount(2);
        record.setGradingStatus(gradingStatus);
        record.setReleaseStatus(releaseStatus);
        record.setPaperSnapshot(objectMapper.writeValueAsString(List.of(
                new PaperSnapshotItem(1L, "SINGLE", "单选", List.of(), "A", "解析", 1,
                        new BigDecimal("10.00"), 1),
                new PaperSnapshotItem(2L, "SHORT", "简答", List.of(), "", "参考要点", 2,
                        new BigDecimal("5.00"), 2, "MANUAL", null))));
        return record;
    }

    private Exam exam() {
        Exam exam = new Exam();
        exam.setId(EXAM_ID);
        exam.setTitle("人工阅卷发布门禁测试");
        exam.setManualQuestionCount(1);
        exam.setManualTotalScore(new BigDecimal("5.00"));
        return exam;
    }

    private void loginAs(Long id, String role) {
        LoginUser user = new LoginUser(id, "student03", "学生三", role);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                user, null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }
}