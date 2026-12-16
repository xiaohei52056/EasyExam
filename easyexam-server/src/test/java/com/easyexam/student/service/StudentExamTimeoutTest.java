package com.easyexam.student.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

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

import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.file.service.FileStorageService;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.question.domain.AnswerConfigValidator;
import com.easyexam.question.dto.QuestionOption;
import com.easyexam.security.LoginUser;
import com.easyexam.student.dto.StudentAnswerSaveRequest;
import com.easyexam.student.dto.StudentResult;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.mapper.SubjectMapper;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Day 2-F-R2 任务 B：考试超时边界的可控时钟单测。
 * 只验证服务端判定逻辑，不做真实等待；真实等待由脚本 verify-day2f-r2.ps1 的 1 分钟考试承担。
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class StudentExamTimeoutTest {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final LocalDateTime BASE = LocalDateTime.of(2026, 12, 11, 22, 0, 0);
    private static final Long STUDENT_ID = 2L;
    private static final Long EXAM_ID = 100L;
    private static final Long RECORD_ID = 900L;
    private static final Long QUESTION_ID = 1L;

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

    private MutableClock clock;

    private StudentExamService service;

    @BeforeEach
    void setUp() {
        clock = new MutableClock(BASE, ZONE);
        when(fileStorageService.listAttachmentsForExamRecord(any())).thenReturn(List.of());
        when(fileStorageService.listAttachmentsForAnswer(any())).thenReturn(List.of());
        StudentQuestionConfigService configService = new StudentQuestionConfigService(
                objectMapper, new AnswerConfigValidator(objectMapper));
        service = new StudentExamService(examMapper, paperMapper, subjectMapper,
                examRecordMapper, answerRecordMapper, fileStorageService, configService, objectMapper, clock);
        LoginUser student = new LoginUser(STUDENT_ID, "student01", "学生一", "STUDENT");
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                student, null, List.of(new SimpleGrantedAuthority("ROLE_STUDENT"))));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("B1 开始考试：截止时间 = 开始时间 + 考试时长")
    void startUsesDurationWhenItIsEarlierThanExamEnd() throws Exception {
        Exam exam = publishedExam(BASE.plusHours(2), 60);
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam);
        when(examRecordMapper.selectOne(any())).thenReturn(null);
        when(examRecordMapper.insert(any(ExamRecord.class))).thenAnswer(invocation -> {
            ExamRecord record = invocation.getArgument(0);
            record.setId(RECORD_ID);
            return 1;
        });
        when(answerRecordMapper.insert(any(AnswerRecord.class))).thenReturn(1);

        service.start(EXAM_ID);

        ExamRecord saved = captureInsertedRecord();
        assertThat(saved.getStartTime()).isEqualTo(BASE);
        assertThat(saved.getDeadline()).isEqualTo(BASE.plusMinutes(60));
    }

    @Test
    @DisplayName("B2 开始考试：考试结束时间早于时长时，截止时间取考试结束时间")
    void startCapsDeadlineByExamEndTime() throws Exception {
        Exam exam = publishedExam(BASE.plusMinutes(30), 60);
        when(examMapper.selectById(EXAM_ID)).thenReturn(exam);
        when(examRecordMapper.selectOne(any())).thenReturn(null);
        when(examRecordMapper.insert(any(ExamRecord.class))).thenAnswer(invocation -> {
            ExamRecord record = invocation.getArgument(0);
            record.setId(RECORD_ID);
            return 1;
        });
        when(answerRecordMapper.insert(any(AnswerRecord.class))).thenReturn(1);

        service.start(EXAM_ID);

        ExamRecord saved = captureInsertedRecord();
        assertThat(saved.getDeadline()).isEqualTo(BASE.plusMinutes(30));
    }

    @Test
    @DisplayName("B3 恰好等于截止时间：仍可保存答案，不触发自动交卷")
    void saveAtExactDeadlineIsAllowed() throws Exception {
        ExamRecord record = inProgressRecord(BASE);
        AnswerRecord answer = answerRecord("B");
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(answerRecordMapper.selectOne(any())).thenReturn(answer);
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(answer));

        var result = service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(
                List.of(new StudentAnswerSaveRequest.AnswerItem(QUESTION_ID, "B"))));

        assertThat(result.answeredCount()).isEqualTo(1);
        verify(examRecordMapper, never()).updateById(any(ExamRecord.class));
        assertThat(record.getStatus()).isEqualTo("IN_PROGRESS");
    }

    @Test
    @DisplayName("B4 超过截止时间 1 秒：保存被拒绝并自动按 TIMEOUT_SUBMITTED 阅卷")
    void saveOneSecondAfterDeadlineAutoGrades() throws Exception {
        ExamRecord record = inProgressRecord(BASE.minusSeconds(1));
        AnswerRecord answer = answerRecord("B");
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(publishedExam(BASE.plusHours(2), 60));
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(answer));

        assertThatThrownBy(() -> service.saveAnswers(RECORD_ID, new StudentAnswerSaveRequest(
                List.of(new StudentAnswerSaveRequest.AnswerItem(QUESTION_ID, "B")))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("考试已超时");

        assertThat(record.getStatus()).isEqualTo("TIMEOUT_SUBMITTED");
        assertThat(record.getSubmitTime()).isEqualTo(BASE);
        assertThat(record.getTotalScore()).isEqualByComparingTo("20");
        assertThat(record.getCorrectCount()).isEqualTo(1);
        verify(examRecordMapper, times(1)).updateById(record);
    }

    @Test
    @DisplayName("B5 恰好等于截止时间交卷：记为正常 SUBMITTED，而不是超时交卷")
    void submitAtExactDeadlineIsNormalSubmission() throws Exception {
        ExamRecord record = inProgressRecord(BASE);
        AnswerRecord answer = answerRecord("B");
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(publishedExam(BASE.plusHours(2), 60));
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(answer));

        StudentResult result = service.submit(RECORD_ID);

        assertThat(result.status()).isEqualTo("SUBMITTED");
        assertThat(result.totalScore()).isEqualByComparingTo("20");
    }

    @Test
    @DisplayName("B6 超时后重复交卷：幂等，不重复阅卷")
    void repeatedSubmitAfterTimeoutIsIdempotent() throws Exception {
        ExamRecord record = inProgressRecord(BASE.minusSeconds(5));
        AnswerRecord answer = answerRecord("B");
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(publishedExam(BASE.plusHours(2), 60));
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(answer));

        StudentResult first = service.submit(RECORD_ID);
        StudentResult second = service.submit(RECORD_ID);

        assertThat(first.status()).isEqualTo("TIMEOUT_SUBMITTED");
        assertThat(second.status()).isEqualTo("TIMEOUT_SUBMITTED");
        assertThat(second.totalScore()).isEqualByComparingTo("20");
        verify(examRecordMapper, times(1)).updateById(record);
    }

    @Test
    @DisplayName("B7 交卷时间截断到秒：首次与重复提交一致")
    void submitTimeIsTruncatedToSecondsAndIdempotent() throws Exception {
        clock.setTime(BASE.withNano(987_654_321));
        ExamRecord record = inProgressRecord(BASE.plusMinutes(30));
        AnswerRecord answer = answerRecord("B");
        when(examRecordMapper.selectOne(any())).thenReturn(record);
        when(examMapper.selectById(EXAM_ID)).thenReturn(publishedExam(BASE.plusHours(2), 60));
        when(answerRecordMapper.selectList(any())).thenReturn(List.of(answer));

        StudentResult first = service.submit(RECORD_ID);
        StudentResult second = service.submit(RECORD_ID);

        assertThat(first.submitTime().getNano()).isZero();
        assertThat(second.submitTime()).isEqualTo(first.submitTime());
        assertThat(second.totalScore()).isEqualByComparingTo("20");
        verify(examRecordMapper, times(1)).updateById(record);
    }

    private ExamRecord captureInsertedRecord() {
        ArgumentCaptor<ExamRecord> captor = ArgumentCaptor.forClass(ExamRecord.class);
        verify(examRecordMapper).insert(captor.capture());
        return captor.getValue();
    }

    private Exam publishedExam(LocalDateTime endTime, int durationMinutes) throws Exception {
        Exam exam = new Exam();
        exam.setId(EXAM_ID);
        exam.setPaperId(1L);
        exam.setSubjectId(1L);
        exam.setTitle("超时边界单测考试");
        exam.setStatus("PUBLISHED");
        exam.setStartTime(BASE.minusMinutes(1));
        exam.setEndTime(endTime);
        exam.setDurationMinutes(durationMinutes);
        exam.setPaperSnapshot(snapshotJson());
        return exam;
    }

    private ExamRecord inProgressRecord(LocalDateTime deadline) throws Exception {
        ExamRecord record = new ExamRecord();
        record.setId(RECORD_ID);
        record.setExamId(EXAM_ID);
        record.setStudentId(STUDENT_ID);
        record.setPaperId(1L);
        record.setPaperSnapshot(snapshotJson());
        record.setStatus("IN_PROGRESS");
        record.setStartTime(deadline.minusMinutes(30));
        record.setDeadline(deadline);
        record.setObjectiveScore(BigDecimal.ZERO);
        record.setTotalScore(BigDecimal.ZERO);
        record.setCorrectCount(0);
        record.setWrongCount(0);
        record.setUnansweredCount(1);
        record.setQuestionCount(1);
        return record;
    }

    private AnswerRecord answerRecord(String answer) {
        AnswerRecord record = new AnswerRecord();
        record.setId(1L);
        record.setExamRecordId(RECORD_ID);
        record.setQuestionId(QUESTION_ID);
        record.setQuestionType("SINGLE");
        record.setAnswer(answer);
        record.setIsCorrect(0);
        record.setScore(BigDecimal.ZERO);
        record.setQuestionScore(new BigDecimal("20"));
        return record;
    }

    private String snapshotJson() throws Exception {
        PaperSnapshotItem item = new PaperSnapshotItem(
                QUESTION_ID,
                "SINGLE",
                "下列说法正确的是？",
                List.of(new QuestionOption("A", "选项 A"), new QuestionOption("B", "选项 B")),
                "B",
                null,
                1,
                new BigDecimal("20"),
                1);
        return objectMapper.writeValueAsString(List.of(item));
    }

    /**
     * 可手动拨动的时钟，用于在单测中跨越截止时间而不真实等待。
     */
    private static final class MutableClock extends Clock {

        private Instant instant;
        private final ZoneId zone;

        private MutableClock(LocalDateTime time, ZoneId zone) {
            this.instant = time.atZone(zone).toInstant();
            this.zone = zone;
        }

        private void setTime(LocalDateTime time) {
            this.instant = time.atZone(zone).toInstant();
        }

        @Override
        public ZoneId getZone() {
            return zone;
        }

        @Override
        public Clock withZone(ZoneId newZone) {
            MutableClock copy = new MutableClock(LocalDateTime.ofInstant(instant, zone), newZone);
            return copy;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
