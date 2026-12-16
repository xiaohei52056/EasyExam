package com.easyexam.student.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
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
import com.easyexam.question.dto.QuestionOption;
import com.easyexam.security.LoginUser;
import com.easyexam.student.dto.StudentReviewDetail;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.mapper.SubjectMapper;

import com.fasterxml.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class StudentReviewServiceTest {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final LocalDateTime BASE = LocalDateTime.of(2026, 12, 12, 17, 0, 0);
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
        when(fileStorageService.listAttachmentsForExamRecord(any())).thenReturn(List.of());
        when(fileStorageService.listAttachmentsForAnswer(any())).thenReturn(List.of());
        StudentQuestionConfigService configService = new StudentQuestionConfigService(
                objectMapper, new AnswerConfigValidator(objectMapper));
        service = new StudentExamService(examMapper, paperMapper, subjectMapper,
                examRecordMapper, answerRecordMapper, fileStorageService, configService, objectMapper,
                Clock.fixed(Instant.parse("2026-12-12T09:00:00Z"), ZONE));
        login(new LoginUser(STUDENT_ID, "student02", "王同学", "STUDENT"));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void reviewReturnsStoredScoresAndUnansweredStatus() throws Exception {
        ExamRecord record = record("SUBMITTED", BASE, new BigDecimal("20.00"));
        record.setCorrectCount(1);
        record.setWrongCount(1);
        record.setUnansweredCount(1);
        record.setQuestionCount(3);
        record.setPaperSnapshot(objectMapper.writeValueAsString(snapshot()));

        AnswerRecord correct = answer(1L, "B", 1, "20.00");
        AnswerRecord wrong = answer(3L, "A,B", 0, "0.00");
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam());
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(wrong, correct));

        StudentReviewDetail detail = service.review(RECORD_ID);

        assertThat(detail.recordId()).isEqualTo(RECORD_ID);
        assertThat(detail.examTitle()).isEqualTo("D3-D 历史答题详情考试");
        assertThat(detail.studentName()).isEqualTo("王同学");
        assertThat(detail.totalScore()).isEqualByComparingTo("60");
        assertThat(detail.earnedScore()).isEqualByComparingTo("20");
        assertThat(detail.correctCount()).isEqualTo(1);
        assertThat(detail.wrongCount()).isEqualTo(1);
        assertThat(detail.unansweredCount()).isEqualTo(1);
        assertThat(detail.questionCount()).isEqualTo(3);
        assertThat(detail.reviewStatus()).isEqualTo("COMPLETED");
        assertThat(detail.questions()).hasSize(3);

        assertThat(detail.questions().get(0).questionNo()).isEqualTo(1);
        assertThat(detail.questions().get(0).studentAnswer()).isEqualTo("B");
        assertThat(detail.questions().get(0).correctAnswer()).isEqualTo("B");
        assertThat(detail.questions().get(0).isCorrect()).isTrue();
        assertThat(detail.questions().get(0).earnedScore()).isEqualByComparingTo("20");
        assertThat(detail.questions().get(0).answerStatus()).isEqualTo("CORRECT");

        assertThat(detail.questions().get(1).questionNo()).isEqualTo(2);
        assertThat(detail.questions().get(1).studentAnswer()).isEqualTo("A,B");
        assertThat(detail.questions().get(1).correctAnswer()).isEqualTo("A,B,D");
        assertThat(detail.questions().get(1).isCorrect()).isFalse();
        assertThat(detail.questions().get(1).earnedScore()).isEqualByComparingTo("0");
        assertThat(detail.questions().get(1).answerStatus()).isEqualTo("WRONG");

        assertThat(detail.questions().get(2).questionNo()).isEqualTo(3);
        assertThat(detail.questions().get(2).studentAnswer()).isEmpty();
        assertThat(detail.questions().get(2).correctAnswer()).isEqualTo("F");
        assertThat(detail.questions().get(2).isCorrect()).isNull();
        assertThat(detail.questions().get(2).earnedScore()).isEqualByComparingTo("0");
        assertThat(detail.questions().get(2).answerStatus()).isEqualTo("UNANSWERED");
    }

    @Test
    void otherStudentRecordIsReportedAsNotFound() {
        when(examRecordMapper.selectOne(any())).thenReturn(null);

        assertThatThrownBy(() -> service.review(RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(404);
        verifyNoInteractions(examMapper, answerRecordMapper);
    }

    @Test
    void inProgressRecordIsNotOpen() {
        ExamRecord record = record("IN_PROGRESS", null, BigDecimal.ZERO);
        record.setCorrectCount(0);
        record.setWrongCount(0);
        record.setUnansweredCount(3);
        record.setQuestionCount(3);
        when(examRecordMapper.selectOne(any())).thenReturn(record);

        assertThatThrownBy(() -> service.review(RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(409);
        verifyNoInteractions(examMapper, answerRecordMapper);
    }

    @Test
    void submittedButNotReviewedRecordIsRejected() {
        ExamRecord record = record("SUBMITTED", null, BigDecimal.ZERO);
        record.setCorrectCount(0);
        record.setWrongCount(0);
        record.setUnansweredCount(3);
        record.setQuestionCount(3);
        when(examRecordMapper.selectOne(any())).thenReturn(record);

        assertThatThrownBy(() -> service.review(RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(409);
        verifyNoInteractions(examMapper, answerRecordMapper);
    }

    @Test
    void teacherCannotCallStudentReview() {
        login(new LoginUser(1L, "teacher01", "张老师", "TEACHER"));

        assertThatThrownBy(() -> service.review(RECORD_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(403);
        verifyNoInteractions(examRecordMapper);
    }

    private ExamRecord record(String status, LocalDateTime submitTime, BigDecimal totalScore) {
        ExamRecord record = new ExamRecord();
        record.setId(RECORD_ID);
        record.setExamId(EXAM_ID);
        record.setStudentId(STUDENT_ID);
        record.setStatus(status);
        record.setSubmitTime(submitTime);
        record.setObjectiveScore(totalScore);
        record.setTotalScore(totalScore);
        record.setCorrectCount(0);
        record.setWrongCount(0);
        record.setUnansweredCount(3);
        record.setQuestionCount(3);
        return record;
    }

    private Exam exam() {
        Exam exam = new Exam();
        exam.setId(EXAM_ID);
        exam.setTitle("D3-D 历史答题详情考试");
        return exam;
    }

    private AnswerRecord answer(Long questionId, String answer, int isCorrect, String score) {
        AnswerRecord record = new AnswerRecord();
        record.setExamRecordId(RECORD_ID);
        record.setQuestionId(questionId);
        record.setAnswer(answer);
        record.setIsCorrect(isCorrect);
        record.setScore(new BigDecimal(score));
        record.setQuestionScore(new BigDecimal("20.00"));
        return record;
    }

    private List<PaperSnapshotItem> snapshot() {
        return List.of(
                new PaperSnapshotItem(1L, "SINGLE", "单选题", List.of(
                        new QuestionOption("A", "选项 A"), new QuestionOption("B", "选项 B")),
                        "B", "单选解析", 3, new BigDecimal("20.00"), 1),
                new PaperSnapshotItem(3L, "MULTIPLE", "多选题", List.of(
                        new QuestionOption("A", "选项 A"), new QuestionOption("B", "选项 B"),
                        new QuestionOption("C", "选项 C"), new QuestionOption("D", "选项 D")),
                        "A,B,D", "多选解析", 3, new BigDecimal("20.00"), 2),
                new PaperSnapshotItem(4L, "JUDGE", "判断题", List.of(
                        new QuestionOption("T", "正确"), new QuestionOption("F", "错误")),
                        "F", "判断解析", 3, new BigDecimal("20.00"), 3));
    }

    private void login(LoginUser user) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                user, null, List.of(new SimpleGrantedAuthority("ROLE_" + user.role()))));
    }
}
