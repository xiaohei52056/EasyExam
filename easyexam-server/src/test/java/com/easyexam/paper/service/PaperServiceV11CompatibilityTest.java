package com.easyexam.paper.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.easyexam.common.BusinessException;
import com.easyexam.paper.dto.PaperQuestionRequest;
import com.easyexam.paper.dto.PaperQuestionView;
import com.easyexam.paper.dto.PaperRequest;
import com.easyexam.paper.dto.PaperView;
import com.easyexam.paper.entity.Paper;
import com.easyexam.paper.entity.PaperQuestion;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.paper.mapper.PaperQuestionMapper;
import com.easyexam.question.dto.QuestionRequest;
import com.easyexam.question.entity.Question;
import com.easyexam.question.mapper.QuestionMapper;
import com.easyexam.security.LoginUser;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;

import com.fasterxml.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PaperServiceV11CompatibilityTest {

    private static final Long TEACHER_ID = 1L;
    private static final Long SUBJECT_ID = 1L;
    private static final Long PAPER_ID = 55L;

    @Mock
    private PaperMapper paperMapper;

    @Mock
    private PaperQuestionMapper paperQuestionMapper;

    @Mock
    private QuestionMapper questionMapper;

    @Mock
    private SubjectMapper subjectMapper;

    @Mock
    private JdbcTemplate jdbcTemplate;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private PaperService service;
    private Map<Long, Paper> paperStore;
    private List<PaperQuestion> savedRelations;
    private List<Question> questions;
    private Subject subject;

    @BeforeEach
    void setUp() throws Exception {
        service = new PaperService(paperMapper, paperQuestionMapper, questionMapper,
                subjectMapper, jdbcTemplate, objectMapper);

        subject = new Subject();
        subject.setId(SUBJECT_ID);
        subject.setName("Vue 3 与微信小程序");
        subject.setCode("VUE-MP");
        subject.setTeacherId(TEACHER_ID);
        subject.setStatus(1);

        String[][] fixtures = {
                {"single.json", "SINGLE", "A"},
                {"multiple.json", "MULTIPLE", "A,B,C"},
                {"judge.json", "JUDGE", "F"},
                {"fill.json", "FILL", "1:reactive|响应式对象; 2:setup"},
                {"short.json", "SHORT", "简答题，按评分要点人工阅卷"},
                {"media.json", "MEDIA", "多媒体作答，按评分要点人工阅卷"},
                {"code.json", "CODE", "代码人工阅卷，无唯一答案"}
        };
        questions = new ArrayList<>();
        long questionId = 1001L;
        for (String[] fixture : fixtures) {
            QuestionRequest request = readFixture(fixture[0]);
            Question question = new Question();
            question.setId(questionId++);
            question.setSubjectId(SUBJECT_ID);
            question.setCreatorId(TEACHER_ID);
            question.setType(request.type());
            question.setGradingMode(request.gradingMode());
            question.setContent(request.content());
            question.setOptions(request.options() == null ? null : objectMapper.writeValueAsString(request.options()));
            question.setAnswer(fixture[2]);
            question.setAnswerConfig(request.answerConfig() == null ? null : request.answerConfig().toString());
            question.setAnalysis(request.analysis());
            question.setDifficulty(request.difficulty());
            question.setDefaultScore(request.defaultScore());
            question.setStatus(1);
            questions.add(question);
        }

        paperStore = new LinkedHashMap<>();
        savedRelations = new ArrayList<>();
        when(subjectMapper.selectById(any())).thenReturn(subject);
        when(questionMapper.selectByIds(any())).thenReturn(questions);
        when(paperMapper.insert(any(Paper.class))).thenAnswer(invocation -> {
            Paper paper = invocation.getArgument(0);
            paper.setId(PAPER_ID);
            paperStore.put(PAPER_ID, paper);
            return 1;
        });
        when(paperMapper.selectById(any())).thenAnswer(invocation -> paperStore.get((Long) invocation.getArgument(0)));
        when(paperQuestionMapper.insert(any(PaperQuestion.class))).thenAnswer(invocation -> {
            PaperQuestion relation = invocation.getArgument(0);
            relation.setId((long) savedRelations.size() + 1);
            savedRelations.add(relation);
            return 1;
        });
        when(paperQuestionMapper.selectList(any())).thenReturn(savedRelations);

        LoginUser teacher = new LoginUser(TEACHER_ID, "teacher01", "张老师", "TEACHER");
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                teacher, null, List.of(new SimpleGrantedAuthority("ROLE_TEACHER"))));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createAndQueryPaperSupportsAllSevenTypesIncludingLegacyObjectiveQuestions() {
        List<PaperQuestionRequest> items = questions.stream()
                .map(question -> new PaperQuestionRequest(question.getId(), question.getDefaultScore()))
                .toList();
        PaperRequest request = new PaperRequest(SUBJECT_ID, "V1.1 七题型综合卷",
                "覆盖旧三题型与新四题型的试卷创建与查询回归", 120, items);

        PaperView created = service.create(request);

        assertThat(created.id()).isEqualTo(PAPER_ID);
        assertThat(created.subjectName()).isEqualTo("Vue 3 与微信小程序");
        assertThat(created.title()).isEqualTo("V1.1 七题型综合卷");
        assertThat(created.totalScore()).isEqualByComparingTo("52.00");
        assertThat(created.questionCount()).isEqualTo(7);
        assertThat(created.durationMinutes()).isEqualTo(120);
        assertThat(created.status()).isEqualTo("DRAFT");
        assertThat(created.creatorId()).isEqualTo(TEACHER_ID);
        assertThat(created.questions()).hasSize(7);
        assertThat(created.questions()).extracting(PaperQuestionView::type)
                .containsExactly("SINGLE", "MULTIPLE", "JUDGE", "FILL", "SHORT", "MEDIA", "CODE");
        assertThat(created.questions()).extracting(PaperQuestionView::questionId)
                .containsExactly(1001L, 1002L, 1003L, 1004L, 1005L, 1006L, 1007L);
        assertThat(created.questions()).extracting(PaperQuestionView::sortOrder)
                .containsExactly(1, 2, 3, 4, 5, 6, 7);

        PaperQuestionView singleView = created.questions().get(0);
        assertThat(singleView.options()).hasSize(4);
        assertThat(singleView.answer()).isEqualTo("A");
        assertThat(singleView.score()).isEqualByComparingTo("5.00");
        PaperQuestionView multipleView = created.questions().get(1);
        assertThat(multipleView.options()).hasSize(4);
        assertThat(multipleView.answer()).isEqualTo("A,B,C");
        PaperQuestionView judgeView = created.questions().get(2);
        assertThat(judgeView.options()).isEmpty();
        assertThat(judgeView.answer()).isEqualTo("F");
        assertThat(judgeView.score()).isEqualByComparingTo("3.00");
        for (int index = 3; index < 7; index++) {
            PaperQuestionView newTypeView = created.questions().get(index);
            assertThat(newTypeView.options()).isEmpty();
            assertThat(newTypeView.answer()).isNotBlank();
            assertThat(newTypeView.answer().length()).isLessThanOrEqualTo(255);
            assertThat(newTypeView.score()).isEqualByComparingTo(questions.get(index).getDefaultScore());
        }

        verify(paperQuestionMapper, times(7)).insert(any(PaperQuestion.class));
        assertThat(savedRelations).hasSize(7);
        assertThat(savedRelations).extracting(PaperQuestion::getSortOrder)
                .containsExactly(1, 2, 3, 4, 5, 6, 7);
        assertThat(savedRelations).extracting(PaperQuestion::getScore)
                .usingElementComparator(java.math.BigDecimal::compareTo)
                .containsExactly(new java.math.BigDecimal("5.00"), new java.math.BigDecimal("8.00"),
                        new java.math.BigDecimal("3.00"), new java.math.BigDecimal("10.00"),
                        new java.math.BigDecimal("8.00"), new java.math.BigDecimal("8.00"),
                        new java.math.BigDecimal("10.00"));

        PaperView queried = service.detail(PAPER_ID);
        assertThat(queried.totalScore()).isEqualByComparingTo("52.00");
        assertThat(queried.questionCount()).isEqualTo(7);
        assertThat(queried.questions()).hasSize(7);
        assertThat(queried.questions().get(4).type()).isEqualTo("SHORT");
        assertThat(queried.questions().get(6).type()).isEqualTo("CODE");
    }

    @Test
    void disabledSubjectBlocksPaperCreateAndUpdateButKeepsDetailReadable() {
        List<PaperQuestionRequest> items = questions.stream()
                .map(question -> new PaperQuestionRequest(question.getId(), question.getDefaultScore()))
                .toList();
        PaperRequest request = new PaperRequest(SUBJECT_ID, "停用课程下的新试卷",
                "不允许创建或修改", 60, items);
        Paper draft = new Paper();
        draft.setId(PAPER_ID);
        draft.setSubjectId(SUBJECT_ID);
        draft.setTitle("停用课程下的草稿试卷");
        draft.setDescription("原有草稿");
        draft.setTotalScore(new java.math.BigDecimal("52.00"));
        draft.setQuestionCount(7);
        draft.setDurationMinutes(60);
        draft.setCreatorId(TEACHER_ID);
        draft.setStatus("DRAFT");
        paperStore.put(PAPER_ID, draft);
        subject.setStatus(0);

        assertThatThrownBy(() -> service.create(request))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("课程已停用，不能在该课程下新建或修改试卷");
        assertThatThrownBy(() -> service.update(PAPER_ID, request))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("课程已停用，不能在该课程下新建或修改试卷");
        verify(paperMapper, never()).insert(any(Paper.class));
        verify(paperMapper, never()).updateById(any(Paper.class));

        PaperView detail = service.detail(PAPER_ID);
        assertThat(detail.id()).isEqualTo(PAPER_ID);
        assertThat(detail.status()).isEqualTo("DRAFT");

        subject.setStatus(1);
        PaperView updated = service.update(PAPER_ID, request);
        assertThat(updated.title()).isEqualTo("停用课程下的新试卷");
        verify(paperMapper, times(1)).updateById(draft);
    }

    private QuestionRequest readFixture(String filename) throws Exception {
        try (var input = new ClassPathResource("fixtures/v1.1/" + filename).getInputStream()) {
            return objectMapper.readValue(input, QuestionRequest.class);
        }
    }
}