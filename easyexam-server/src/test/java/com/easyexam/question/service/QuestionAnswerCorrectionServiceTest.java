package com.easyexam.question.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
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
import com.easyexam.grade.service.GradingScoreCalculator;
import com.easyexam.question.dto.QuestionAnswerCorrectionRequest;
import com.easyexam.question.dto.QuestionAnswerCorrectionResult;
import com.easyexam.question.entity.Question;
import com.easyexam.question.mapper.QuestionMapper;
import com.easyexam.security.LoginUser;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class QuestionAnswerCorrectionServiceTest {

    private static final Long TEACHER_ID = 1L;
    private static final Long SUBJECT_ID = 10L;
    private static final Long QUESTION_ID = 100L;
    private static final Long SHORT_ID = 200L;
    private static final Long EXAM_ID = 500L;
    private static final LocalDateTime RELEASED_AT = LocalDateTime.of(2026, 12, 16, 12, 0);

    @Mock
    private QuestionMapper questionMapper;
    @Mock
    private SubjectMapper subjectMapper;
    @Mock
    private ExamMapper examMapper;
    @Mock
    private ExamRecordMapper examRecordMapper;
    @Mock
    private AnswerRecordMapper answerRecordMapper;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private QuestionAnswerCorrectionService service;
    private Question question;
    private Subject subject;
    private Exam exam;
    private ExamRecord publishedRecord;
    private ExamRecord inProgressRecord;
    private ExamRecord pendingRecord;
    private List<AnswerRecord> publishedAnswers;
    private List<AnswerRecord> pendingAnswers;

    @BeforeEach
    void setUp() throws Exception {
        service = new QuestionAnswerCorrectionService(questionMapper, subjectMapper, examMapper,
                examRecordMapper, answerRecordMapper, new GradingScoreCalculator(objectMapper), objectMapper);

        subject = new Subject();
        subject.setId(SUBJECT_ID);
        subject.setTeacherId(TEACHER_ID);
        subject.setStatus(1);

        question = new Question();
        question.setId(QUESTION_ID);
        question.setSubjectId(SUBJECT_ID);
        question.setCreatorId(TEACHER_ID);
        question.setType("SINGLE");
        question.setGradingMode("AUTO");
        question.setContent("单选题题干");
        question.setOptions("[{\"key\":\"A\",\"text\":\"选项A\"},{\"key\":\"B\",\"text\":\"选项B\"},{\"key\":\"C\",\"text\":\"选项C\"}]");
        question.setAnswer("A");

        exam = new Exam();
        exam.setId(EXAM_ID);
        exam.setPublisherId(TEACHER_ID);
        exam.setStatus("CLOSED");
        exam.setPaperSnapshot(snapshotJson("A"));

        publishedRecord = record(901L, "SUBMITTED", "COMPLETED", "PUBLISHED");
        publishedRecord.setReleasedAt(RELEASED_AT);
        publishedRecord.setReleasedBy(TEACHER_ID);
        publishedRecord.setObjectiveScore(new BigDecimal("0.00"));
        publishedRecord.setSubjectiveScore(new BigDecimal("5.00"));
        publishedRecord.setTotalScore(new BigDecimal("5.00"));
        publishedRecord.setCorrectCount(1);
        publishedRecord.setWrongCount(1);
        publishedRecord.setUnansweredCount(0);
        inProgressRecord = record(902L, "IN_PROGRESS", null, "NOT_READY");
        pendingRecord = record(903L, "SUBMITTED", "PENDING_MANUAL", "NOT_READY");
        pendingRecord.setObjectiveScore(new BigDecimal("5.00"));
        pendingRecord.setSubjectiveScore(new BigDecimal("0.00"));
        pendingRecord.setTotalScore(new BigDecimal("5.00"));
        pendingRecord.setCorrectCount(1);
        pendingRecord.setWrongCount(1);

        publishedAnswers = new ArrayList<>();
        publishedAnswers.add(answer(QUESTION_ID, "B", 0, 0, "AUTO_GRADED"));
        publishedAnswers.add(answer(SHORT_ID, null, 1, 5, "GRADED_MANUAL"));
        pendingAnswers = new ArrayList<>();
        pendingAnswers.add(answer(QUESTION_ID, "A", 1, 5, "AUTO_GRADED"));
        pendingAnswers.add(answer(SHORT_ID, null, 0, 0, "PENDING_MANUAL"));

        lenient().when(questionMapper.selectById(QUESTION_ID)).thenReturn(question);
        lenient().when(subjectMapper.selectById(SUBJECT_ID)).thenReturn(subject);
        lenient().when(examMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(exam)));
        lenient().when(examRecordMapper.selectList(any())).thenReturn(
                new ArrayList<>(List.of(publishedRecord, inProgressRecord, pendingRecord)));
        lenient().when(answerRecordMapper.selectList(any())).thenReturn(
                new ArrayList<>(publishedAnswers), new ArrayList<>(pendingAnswers));
        lenient().when(questionMapper.updateById(any(Question.class))).thenReturn(1);
        lenient().when(examMapper.updateById(any(Exam.class))).thenReturn(1);
        lenient().when(examRecordMapper.updateById(any(ExamRecord.class))).thenReturn(1);
        lenient().when(answerRecordMapper.updateById(any(AnswerRecord.class))).thenReturn(1);

        LoginUser teacher = new LoginUser(TEACHER_ID, "teacher01", "张老师", "TEACHER");
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                teacher, null, List.of(new SimpleGrantedAuthority("ROLE_TEACHER"))));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void correctingAnswerUpdatesSnapshotsAndRegradesSubmittedAndPublishedRecords() throws Exception {
        QuestionAnswerCorrectionResult result = service.correctAnswer(QUESTION_ID,
                new QuestionAnswerCorrectionRequest(" b "));

        assertThat(question.getAnswer()).isEqualTo("B");
        assertThat(result.oldAnswer()).isEqualTo("A");
        assertThat(result.newAnswer()).isEqualTo("B");
        assertThat(result.affectedExamCount()).isEqualTo(1);
        assertThat(result.affectedRecordCount()).isEqualTo(3);
        assertThat(result.regradedRecordCount()).isEqualTo(2);
        assertThat(result.changedRecordCount()).isEqualTo(2);

        JsonNode examSnapshot = objectMapper.readTree(exam.getPaperSnapshot());
        JsonNode examItem = findItem(examSnapshot, QUESTION_ID);
        assertThat(examItem.get("answer").asText()).isEqualTo("B");
        assertThat(findItem(examSnapshot, SHORT_ID).get("answer").asText()).isEqualTo("参考答案");
        for (ExamRecord record : List.of(publishedRecord, inProgressRecord, pendingRecord)) {
            assertThat(findItem(objectMapper.readTree(record.getPaperSnapshot()), QUESTION_ID)
                    .get("answer").asText()).isEqualTo("B");
        }

        // 已发布答卷：客观题从 0 分变为 5 分，总分 5 -> 10，发布状态与发布时间保持不变
        assertThat(publishedRecord.getObjectiveScore()).isEqualByComparingTo("5.00");
        assertThat(publishedRecord.getSubjectiveScore()).isEqualByComparingTo("5.00");
        assertThat(publishedRecord.getTotalScore()).isEqualByComparingTo("10.00");
        assertThat(publishedRecord.getCorrectCount()).isEqualTo(2);
        assertThat(publishedRecord.getWrongCount()).isZero();
        assertThat(publishedRecord.getGradingStatus()).isEqualTo("COMPLETED");
        assertThat(publishedRecord.getReleaseStatus()).isEqualTo("PUBLISHED");
        assertThat(publishedRecord.getReleasedAt()).isEqualTo(RELEASED_AT);
        assertThat(publishedRecord.getReleasedBy()).isEqualTo(TEACHER_ID);
        assertThat(publishedAnswers.get(0).getIsCorrect()).isEqualTo(1);
        assertThat(publishedAnswers.get(0).getScore()).isEqualByComparingTo("5.00");
        assertThat(publishedAnswers.get(1).getScore()).isEqualByComparingTo("5.00");

        // 待人工阅卷答卷：原正确答案变为错误，客观分 5 -> 0，人工待阅卷状态保持不变
        assertThat(pendingRecord.getObjectiveScore()).isEqualByComparingTo("0.00");
        assertThat(pendingRecord.getSubjectiveScore()).isEqualByComparingTo("0.00");
        assertThat(pendingRecord.getTotalScore()).isEqualByComparingTo("0.00");
        assertThat(pendingRecord.getCorrectCount()).isZero();
        assertThat(pendingRecord.getWrongCount()).isEqualTo(2);
        assertThat(pendingRecord.getGradingStatus()).isEqualTo("PENDING_MANUAL");
        assertThat(pendingRecord.getReleaseStatus()).isEqualTo("NOT_READY");

        // 进行中的答卷只更新快照，不提前评分或改动状态
        assertThat(inProgressRecord.getStatus()).isEqualTo("IN_PROGRESS");
        assertThat(inProgressRecord.getObjectiveScore()).isEqualByComparingTo("0.00");
        assertThat(inProgressRecord.getTotalScore()).isEqualByComparingTo("0.00");
        verify(questionMapper).updateById(question);
        verify(examMapper).updateById(exam);
        verify(examRecordMapper).updateById(publishedRecord);
        verify(examRecordMapper).updateById(inProgressRecord);
        verify(examRecordMapper).updateById(pendingRecord);
    }

    @Test
    void manualQuestionTypeIsRejected() {
        question.setType("SHORT");
        question.setAnswer("参考答案");
        assertThatThrownBy(() -> service.correctAnswer(QUESTION_ID, new QuestionAnswerCorrectionRequest("新答案")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("仅支持更正单选题、多选题、判断题");
        verify(questionMapper, never()).updateById(any(Question.class));
        verify(examMapper, never()).updateById(any(Exam.class));
    }

    @Test
    void disabledSubjectIsRejected() {
        subject.setStatus(0);
        assertThatThrownBy(() -> service.correctAnswer(QUESTION_ID, new QuestionAnswerCorrectionRequest("B")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("课程已停用");
        verify(questionMapper, never()).updateById(any(Question.class));
    }

    @Test
    void nonOwnerIsRejectedWith404() {
        question.setCreatorId(2L);
        assertThatThrownBy(() -> service.correctAnswer(QUESTION_ID, new QuestionAnswerCorrectionRequest("B")))
                .isInstanceOf(BusinessException.class)
                .hasMessage("题目不存在");
        verify(questionMapper, never()).updateById(any(Question.class));
    }

    private ExamRecord record(Long id, String status, String gradingStatus, String releaseStatus) throws Exception {
        ExamRecord record = new ExamRecord();
        record.setId(id);
        record.setExamId(EXAM_ID);
        record.setStudentId(id + 1000);
        record.setPaperId(300L);
        record.setPaperSnapshot(snapshotJson("A"));
        record.setStatus(status);
        record.setGradingStatus(gradingStatus);
        record.setReleaseStatus(releaseStatus);
        record.setQuestionCount(2);
        record.setObjectiveScore(new BigDecimal("0.00"));
        record.setSubjectiveScore(new BigDecimal("0.00"));
        record.setTotalScore(new BigDecimal("0.00"));
        record.setCorrectCount(0);
        record.setWrongCount(0);
        record.setUnansweredCount(0);
        return record;
    }

    private AnswerRecord answer(Long questionId, String value, int isCorrect, int score, String gradingStatus) {
        AnswerRecord answer = new AnswerRecord();
        answer.setQuestionId(questionId);
        answer.setAnswer(value);
        answer.setIsCorrect(isCorrect);
        answer.setScore(new BigDecimal(score + ".00"));
        answer.setQuestionScore(new BigDecimal("5.00"));
        answer.setGradingStatus(gradingStatus);
        if (SHORT_ID.equals(questionId)) {
            answer.setAnswerText("简答内容");
        }
        return answer;
    }

    private String snapshotJson(String answer) throws Exception {
        List<PaperSnapshotItem> items = List.of(
                new PaperSnapshotItem(QUESTION_ID, "SINGLE", "单选题题干",
                        List.of(new com.easyexam.question.dto.QuestionOption("A", "选项A"),
                                new com.easyexam.question.dto.QuestionOption("B", "选项B"),
                                new com.easyexam.question.dto.QuestionOption("C", "选项C")),
                        answer, "解析", 2, new BigDecimal("5.00"), 1, "AUTO", null),
                new PaperSnapshotItem(SHORT_ID, "SHORT", "简答题题干",
                        List.of(), "参考答案", "简答解析", 3, new BigDecimal("5.00"), 2, "MANUAL", null));
        return objectMapper.writeValueAsString(items);
    }

    private JsonNode findItem(JsonNode snapshot, Long questionId) {
        for (JsonNode item : snapshot) {
            if (item.get("questionId").asLong() == questionId) {
                return item;
            }
        }
        throw new AssertionError("snapshot item not found: " + questionId);
    }
}