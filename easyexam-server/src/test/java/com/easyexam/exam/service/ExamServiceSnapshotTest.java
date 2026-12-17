package com.easyexam.exam.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.ExamRequest;
import com.easyexam.exam.dto.ExamView;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.paper.entity.Paper;
import com.easyexam.paper.entity.PaperQuestion;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.paper.mapper.PaperQuestionMapper;
import com.easyexam.question.domain.AnswerConfigValidator;
import com.easyexam.question.dto.QuestionRequest;
import com.easyexam.question.entity.Question;
import com.easyexam.question.mapper.QuestionMapper;
import com.easyexam.security.LoginUser;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ExamServiceSnapshotTest {

    private static final Long TEACHER_ID = 1L;
    private static final Long SUBJECT_ID = 5L;
    private static final Long PAPER_ID = 10L;
    private static final Long EXAM_ID = 500L;
    private static final LocalDateTime BASE_TIME = LocalDateTime.of(2026, 12, 16, 10, 0);

    @Mock
    private ExamMapper examMapper;

    @Mock
    private PaperMapper paperMapper;

    @Mock
    private PaperQuestionMapper paperQuestionMapper;

    @Mock
    private QuestionMapper questionMapper;

    @Mock
    private SubjectMapper subjectMapper;

    @Mock
    private ExamRecordMapper examRecordMapper;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Clock fixedClock = Clock.fixed(
            BASE_TIME.atZone(ZoneId.of("Asia/Shanghai")).toInstant(), ZoneId.of("Asia/Shanghai"));

    private ExamService service;
    private Exam exam;
    private Paper paper;
    private Subject subject;
    private List<PaperQuestion> relations;
    private List<Question> questions;

    @BeforeEach
    void setUp() throws Exception {
        service = new ExamService(examMapper, paperMapper, paperQuestionMapper, questionMapper,
                subjectMapper, objectMapper, new AnswerConfigValidator(objectMapper), examRecordMapper, fixedClock);

        subject = new Subject();
        subject.setId(SUBJECT_ID);
        subject.setName("Vue 3 与微信小程序");
        subject.setCode("VUE-MP");
        subject.setTeacherId(TEACHER_ID);
        subject.setStatus(1);

        paper = new Paper();
        paper.setId(PAPER_ID);
        paper.setSubjectId(SUBJECT_ID);
        paper.setTitle("Vue 3 期末综合卷");
        paper.setDescription("含七种题型中的五类示意");
        paper.setTotalScore(new BigDecimal("75.00"));
        paper.setQuestionCount(5);
        paper.setDurationMinutes(60);
        paper.setCreatorId(TEACHER_ID);
        paper.setStatus("DRAFT");

        exam = new Exam();
        exam.setId(EXAM_ID);
        exam.setPaperId(PAPER_ID);
        exam.setSubjectId(SUBJECT_ID);
        exam.setTitle("Vue 3 期末考试");
        exam.setDescription("A1-1 快照与人工题统计测试");
        exam.setStartTime(BASE_TIME.plusMinutes(10));
        exam.setEndTime(BASE_TIME.plusHours(2));
        exam.setDurationMinutes(60);
        exam.setManualQuestionCount(0);
        exam.setManualTotalScore(new BigDecimal("0.00"));
        exam.setStatus("DRAFT");
        exam.setPublisherId(TEACHER_ID);

        relations = new ArrayList<>();
        questions = new ArrayList<>();
        addQuestion(1001L, "single.json", new BigDecimal("20.00"), 1, "A", "单选题解析");
        addQuestion(1002L, "fill.json", new BigDecimal("10.00"), 2, "1:reactive|响应式对象; 2:setup", "填空题解析");
        addQuestion(1003L, "short.json", new BigDecimal("15.00"), 3, "简答题，按评分要点人工阅卷", "简答题解析");
        addQuestion(1004L, "media.json", new BigDecimal("5.00"), 4, "多媒体作答，按评分要点人工阅卷", "多媒体题解析");
        addQuestion(1005L, "code.json", new BigDecimal("25.00"), 5, "代码人工阅卷，无唯一答案", "编程题解析");

        when(subjectMapper.selectById(any())).thenReturn(subject);
        when(paperMapper.selectById(any())).thenReturn(paper);
        when(examMapper.selectById(any())).thenReturn(exam);
        when(paperQuestionMapper.selectList(any())).thenReturn(relations);
        when(questionMapper.selectByIds(any())).thenReturn(questions);
        when(examRecordMapper.selectCount(any())).thenReturn(0L);

        LoginUser teacher = new LoginUser(TEACHER_ID, "teacher01", "张老师", "TEACHER");
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                teacher, null, List.of(new SimpleGrantedAuthority("ROLE_TEACHER"))));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void publishBuildsExtendedSnapshotAndCountsManualQuestionsFromPublishedSnapshot() throws Exception {
        ExamView view = service.publish(EXAM_ID);

        assertThat(view.status()).isEqualTo("PUBLISHED");
        assertThat(view.hasSnapshot()).isTrue();
        assertThat(view.manualQuestionCount()).isEqualTo(3);
        assertThat(view.manualTotalScore()).isEqualByComparingTo("45.00");
        assertThat(view.publisherId()).isEqualTo(TEACHER_ID);
        assertThat(paper.getStatus()).isEqualTo("PUBLISHED");

        ArgumentCaptor<Exam> examCaptor = ArgumentCaptor.forClass(Exam.class);
        verify(examMapper, times(1)).updateById(examCaptor.capture());
        Exam saved = examCaptor.getValue();
        assertThat(saved.getStatus()).isEqualTo("PUBLISHED");
        assertThat(saved.getPublishedAt()).isEqualTo(LocalDateTime.now(fixedClock));
        assertThat(saved.getManualQuestionCount()).isEqualTo(3);
        assertThat(saved.getManualTotalScore()).isEqualByComparingTo("45.00");
        verify(paperMapper, times(1)).updateById(paper);

        JsonNode snapshot = objectMapper.readTree(saved.getPaperSnapshot());
        assertThat(snapshot.isArray()).isTrue();
        assertThat(snapshot).hasSize(5);

        assertThat(snapshot.get(0).get("questionId").asLong()).isEqualTo(1001L);
        assertThat(snapshot.get(0).get("type").asText()).isEqualTo("SINGLE");
        assertThat(snapshot.get(0).get("gradingMode").asText()).isEqualTo("AUTO");
        assertThat(snapshot.get(0).get("answerConfig").isNull()).isTrue();
        assertThat(snapshot.get(0).get("score").decimalValue()).isEqualByComparingTo("20.00");
        assertThat(snapshot.get(0).get("options")).hasSize(4);

        assertThat(snapshot.get(1).get("type").asText()).isEqualTo("FILL");
        assertThat(snapshot.get(1).get("gradingMode").asText()).isEqualTo("AUTO");
        assertThat(snapshot.get(1).get("answerConfig").get("version").asInt()).isEqualTo(1);
        assertThat(snapshot.get(1).get("answerConfig").get("blanks").get(0).get("acceptAnswers").get(0).asText())
                .isEqualTo("reactive");
        assertThat(snapshot.get(1).get("answerConfig").get("whitespaceMode").asText()).isEqualTo("TRIM_COLLAPSE");

        assertThat(snapshot.get(2).get("type").asText()).isEqualTo("SHORT");
        assertThat(snapshot.get(2).get("gradingMode").asText()).isEqualTo("MANUAL");
        assertThat(snapshot.get(2).get("answerConfig").get("referenceAnswer").asText()).contains("Proxy");
        assertThat(snapshot.get(2).get("answerConfig").get("rubric").asText()).isNotBlank();
        assertThat(snapshot.get(2).get("score").decimalValue()).isEqualByComparingTo("15.00");

        assertThat(snapshot.get(3).get("type").asText()).isEqualTo("MEDIA");
        assertThat(snapshot.get(3).get("gradingMode").asText()).isEqualTo("MANUAL");
        assertThat(snapshot.get(3).get("answerConfig").get("maxCount").asInt()).isEqualTo(3);
        assertThat(snapshot.get(3).get("answerConfig").get("maxFileSizeMb").asInt()).isEqualTo(5);
        assertThat(snapshot.get(3).get("answerConfig").get("textRequired").asBoolean()).isTrue();

        assertThat(snapshot.get(4).get("type").asText()).isEqualTo("CODE");
        assertThat(snapshot.get(4).get("gradingMode").asText()).isEqualTo("MANUAL");
        assertThat(snapshot.get(4).get("answerConfig").get("languages")).hasSize(5);
        assertThat(snapshot.get(4).get("answerConfig").get("ioExamples")).hasSize(2);
        assertThat(snapshot.get(4).get("score").decimalValue()).isEqualByComparingTo("25.00");
    }

    @Test
    void repeatedPublishIsIdempotentAndDoesNotRecountOrUpdateAgain() {
        ExamView first = service.publish(EXAM_ID);
        ExamView second = service.publish(EXAM_ID);

        assertThat(first.manualQuestionCount()).isEqualTo(3);
        assertThat(second.manualQuestionCount()).isEqualTo(3);
        assertThat(second.manualTotalScore()).isEqualByComparingTo("45.00");
        assertThat(exam.getManualQuestionCount()).isEqualTo(3);
        assertThat(exam.getManualTotalScore()).isEqualByComparingTo("45.00");
        verify(examMapper, times(1)).updateById(exam);
        verify(paperMapper, times(1)).updateById(paper);
    }

    @Test
    void publishedSnapshotStaysFrozenAfterQuestionBankChanges() throws Exception {
        service.publish(EXAM_ID);
        String frozenSnapshot = exam.getPaperSnapshot();
        assertThat(frozenSnapshot).contains("Vue 3 的响应式核心 API 是？", "Object.defineProperty");

        Question single = questions.get(0);
        single.setContent("题库已经修改后的题干");
        single.setAnswer("B");
        single.setOptions("[{\"key\":\"A\",\"text\":\"changed\"}]");
        Question shortQuestion = questions.get(2);
        shortQuestion.setAnswerConfig("""
                {"version":1,"referenceAnswer":"被修改的参考答案","rubric":"被修改的评分细则"}
                """);
        relations.get(2).setScore(new BigDecimal("100.00"));

        ExamView detail = service.detail(EXAM_ID);

        assertThat(detail.status()).isEqualTo("PUBLISHED");
        assertThat(detail.manualQuestionCount()).isEqualTo(3);
        assertThat(detail.manualTotalScore()).isEqualByComparingTo("45.00");
        assertThat(exam.getPaperSnapshot()).isEqualTo(frozenSnapshot);
        assertThat(exam.getPaperSnapshot()).doesNotContain("题库已经修改后的题干", "被修改的参考答案", "被修改的评分细则");

        JsonNode snapshot = objectMapper.readTree(exam.getPaperSnapshot());
        assertThat(snapshot.get(0).get("content").asText()).isEqualTo("Vue 3 的响应式核心 API 是？");
        assertThat(snapshot.get(0).get("answer").asText()).isEqualTo("A");
        assertThat(snapshot.get(2).get("answerConfig").get("referenceAnswer").asText()).contains("Object.defineProperty");
        assertThat(snapshot.get(2).get("score").decimalValue()).isEqualByComparingTo("15.00");
        verify(examMapper, times(1)).updateById(exam);
    }

    @Test
    void closedExamCanReopenBeforeEndTimeAndKeepsFrozenSnapshot() {
        service.publish(EXAM_ID);
        String frozenSnapshot = exam.getPaperSnapshot();
        LocalDateTime originalPublishedAt = exam.getPublishedAt();
        exam.setStatus("CLOSED");
        org.mockito.Mockito.clearInvocations(examMapper, paperMapper, paperQuestionMapper);

        ExamView view = service.publish(EXAM_ID);

        assertThat(view.status()).isEqualTo("PUBLISHED");
        assertThat(exam.getStatus()).isEqualTo("PUBLISHED");
        assertThat(exam.getPaperSnapshot()).isEqualTo(frozenSnapshot);
        assertThat(exam.getPublishedAt()).isEqualTo(originalPublishedAt);
        verify(examMapper, times(1)).updateById(exam);
        verify(paperQuestionMapper, never()).selectList(any());
        verify(paperMapper, never()).updateById(any(Paper.class));
    }

    @Test
    void closedExamCannotReopenAfterEndTime() {
        exam.setStatus("CLOSED");
        exam.setEndTime(BASE_TIME.minusMinutes(1));

        assertThatThrownBy(() -> service.publish(EXAM_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("考试结束时间已过，不能重新开放")
                .satisfies(exception -> assertThat(((BusinessException) exception).getCode()).isEqualTo(400));
        assertThat(exam.getStatus()).isEqualTo("CLOSED");
        verify(examMapper, never()).updateById(any(Exam.class));
    }

    @Test
    void historicalPublishedExamDetailDoesNotRewriteOldSnapshot() {
        String legacySnapshot = """
                [{"questionId":101,"type":"SINGLE","content":"旧单选题","options":[{"key":"A","text":"a"},{"key":"B","text":"b"}],"answer":"A","analysis":"","difficulty":2,"score":5.0,"sortOrder":1},
                 {"questionId":102,"type":"MULTIPLE","content":"旧多选题","options":[{"key":"A","text":"a"},{"key":"B","text":"b"}],"answer":"A,B","analysis":"","difficulty":2,"score":4.0,"sortOrder":2},
                 {"questionId":103,"type":"JUDGE","content":"旧判断题","options":[],"answer":"T","analysis":"","difficulty":1,"score":2.0,"sortOrder":3}]
                """;
        exam.setStatus("PUBLISHED");
        exam.setPaperSnapshot(legacySnapshot);
        exam.setManualQuestionCount(null);
        exam.setManualTotalScore(null);
        exam.setPublishedAt(BASE_TIME.minusDays(2));

        ExamView view = service.detail(EXAM_ID);

        assertThat(view.status()).isEqualTo("PUBLISHED");
        assertThat(view.hasSnapshot()).isTrue();
        assertThat(view.manualQuestionCount()).isZero();
        assertThat(view.manualTotalScore()).isEqualByComparingTo("0");
        assertThat(exam.getPaperSnapshot()).isEqualTo(legacySnapshot);
        verify(examMapper, never()).updateById(any(Exam.class));
        verify(paperQuestionMapper, never()).selectList(any());
    }

    @Test
    void publishRejectsQuestionBankDataThatViolatesV11Rules() throws Exception {
        Question single = questions.get(0);
        single.setGradingMode("MANUAL");
        assertThatThrownBy(() -> service.publish(EXAM_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("题目阅卷模式与题型不匹配")
                .satisfies(exception -> assertThat(((BusinessException) exception).getCode()).isEqualTo(409));
        single.setGradingMode("AUTO");

        Question shortQuestion = questions.get(2);
        shortQuestion.setAnswerConfig("{\"version\":1,\"referenceAnswer\":\"\",\"rubric\":\"\"}");
        assertThatThrownBy(() -> service.publish(EXAM_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("题目题型配置无效，不能发布考试")
                .hasMessageContaining("简答题参考答案与评分细则不能同时为空")
                .satisfies(exception -> assertThat(((BusinessException) exception).getCode()).isEqualTo(409));
        shortQuestion.setAnswerConfig(readFixture("short.json").answerConfig().toString());

        Question fill = questions.get(1);
        fill.setType("FILL_BLANK");
        assertThatThrownBy(() -> service.publish(EXAM_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("试卷包含不支持的题型")
                .satisfies(exception -> assertThat(((BusinessException) exception).getCode()).isEqualTo(409));

        assertThat(exam.getStatus()).isEqualTo("DRAFT");
        assertThat(exam.getPaperSnapshot()).isNull();
        assertThat(paper.getStatus()).isEqualTo("DRAFT");
        verify(examMapper, never()).updateById(any(Exam.class));
        verify(paperMapper, never()).updateById(any(Paper.class));
    }

    @Test
    void disabledSubjectBlocksDraftExamWriteAndPublishButKeepsExistingExamRunning() {
        subject.setStatus(0);
        ExamRequest request = new ExamRequest(PAPER_ID, "停用课程下的新考试", "",
                BASE_TIME.plusMinutes(10), BASE_TIME.plusHours(2), 60);

        assertThatThrownBy(() -> service.create(request))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("课程已停用，不能在该课程下新建或修改考试")
                .satisfies(exception -> assertThat(((BusinessException) exception).getCode()).isEqualTo(409));
        assertThatThrownBy(() -> service.update(EXAM_ID, request))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("课程已停用，不能在该课程下新建或修改考试")
                .satisfies(exception -> assertThat(((BusinessException) exception).getCode()).isEqualTo(409));
        assertThatThrownBy(() -> service.publish(EXAM_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("课程已停用，不能发布该课程下的考试")
                .satisfies(exception -> assertThat(((BusinessException) exception).getCode()).isEqualTo(409));
        verify(examMapper, never()).insert(any(Exam.class));
        verify(examMapper, never()).updateById(any(Exam.class));

        exam.setStatus("PUBLISHED");
        ExamView closed = service.close(EXAM_ID);
        assertThat(closed.status()).isEqualTo("CLOSED");
        ExamView reopened = service.publish(EXAM_ID);
        assertThat(reopened.status()).isEqualTo("PUBLISHED");
        assertThat(exam.getStatus()).isEqualTo("PUBLISHED");
    }

    @Test
    void copyClosedExamCreatesFreshDraftWithoutSnapshotOrPublishedState() {
        exam.setStatus("CLOSED");
        exam.setPaperSnapshot("[{\"questionId\":1001}]");
        exam.setPublishedAt(BASE_TIME.minusDays(1));
        when(examMapper.insert(any(Exam.class))).thenReturn(1);

        ExamView view = service.copy(EXAM_ID);

        assertThat(view.status()).isEqualTo("DRAFT");
        assertThat(view.title()).isEqualTo("Vue 3 期末考试（副本）");
        assertThat(view.hasSnapshot()).isFalse();
        assertThat(view.publishedAt()).isNull();
        assertThat(view.manualQuestionCount()).isZero();
        assertThat(view.manualTotalScore()).isEqualByComparingTo("0.00");
        ArgumentCaptor<Exam> captor = ArgumentCaptor.forClass(Exam.class);
        verify(examMapper).insert(captor.capture());
        Exam saved = captor.getValue();
        assertThat(saved.getStatus()).isEqualTo("DRAFT");
        assertThat(saved.getPaperSnapshot()).isNull();
        assertThat(saved.getPublishedAt()).isNull();
        assertThat(saved.getPublisherId()).isEqualTo(TEACHER_ID);
        assertThat(saved.getPaperId()).isEqualTo(PAPER_ID);
        assertThat(saved.getStartTime()).isEqualTo(exam.getStartTime());
        assertThat(saved.getEndTime()).isEqualTo(exam.getEndTime());
    }

    @Test
    void copyDisabledSubjectExamIsRejected() {
        exam.setStatus("CLOSED");
        subject.setStatus(0);
        assertThatThrownBy(() -> service.copy(EXAM_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("课程已停用");
        verify(examMapper, never()).insert(any(Exam.class));
    }

    @Test
    void deleteOnlyAllowsDraftOrClosedExamsWithoutRecords() {
        exam.setStatus("PUBLISHED");
        assertThatThrownBy(() -> service.delete(EXAM_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("已发布考试不能删除");
        verify(examMapper, never()).deleteById(any(Long.class));

        exam.setStatus("CLOSED");
        when(examRecordMapper.selectCount(any())).thenReturn(1L);
        assertThatThrownBy(() -> service.delete(EXAM_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("已有学生答卷");
        verify(examMapper, never()).deleteById(any(Long.class));

        when(examRecordMapper.selectCount(any())).thenReturn(0L);
        service.delete(EXAM_ID);
        verify(examMapper).deleteById(EXAM_ID);

        exam.setStatus("DRAFT");
        service.delete(EXAM_ID);
        verify(examMapper, times(2)).deleteById(EXAM_ID);
    }

    private void addQuestion(Long id, String fixtureFile, BigDecimal score, int sortOrder,
            String answer, String analysis) throws Exception {
        QuestionRequest fixture = readFixture(fixtureFile);
        Question question = new Question();
        question.setId(id);
        question.setSubjectId(SUBJECT_ID);
        question.setCreatorId(TEACHER_ID);
        question.setType(fixture.type());
        question.setGradingMode(fixture.gradingMode() == null
                ? com.easyexam.question.domain.QuestionType.fromCode(fixture.type()).getGradingMode().name()
                : fixture.gradingMode());
        question.setContent(fixture.content());
        question.setOptions(fixture.options() == null ? null : objectMapper.writeValueAsString(fixture.options()));
        question.setAnswer(answer);
        question.setAnswerConfig(fixture.answerConfig() == null ? null : fixture.answerConfig().toString());
        question.setAnalysis(analysis);
        question.setDifficulty(fixture.difficulty());
        question.setDefaultScore(fixture.defaultScore());
        question.setStatus(1);
        questions.add(question);

        PaperQuestion relation = new PaperQuestion();
        relation.setId(9000L + sortOrder);
        relation.setPaperId(PAPER_ID);
        relation.setQuestionId(id);
        relation.setScore(score);
        relation.setSortOrder(sortOrder);
        relations.add(relation);
    }

    private QuestionRequest readFixture(String filename) throws Exception {
        try (var input = new ClassPathResource("fixtures/v1.1/" + filename).getInputStream()) {
            return objectMapper.readValue(input, QuestionRequest.class);
        }
    }
}