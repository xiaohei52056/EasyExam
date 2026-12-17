package com.easyexam.question.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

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

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.common.BusinessException;
import com.easyexam.common.PageResult;
import com.easyexam.question.domain.AnswerConfigValidator;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.question.dto.QuestionRequest;
import com.easyexam.question.dto.QuestionView;
import com.easyexam.question.entity.Question;
import com.easyexam.question.mapper.QuestionMapper;
import com.easyexam.security.LoginUser;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class QuestionServiceTest {

    private static final Long TEACHER_ID = 1L;
    private static final Long SUBJECT_ID = 1L;

    @Mock
    private QuestionMapper questionMapper;

    @Mock
    private SubjectMapper subjectMapper;

    @Mock
    private JdbcTemplate jdbcTemplate;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private QuestionService service;
    private Map<Long, Question> store;
    private AtomicLong idSequence;
    private Subject subject;

    @BeforeEach
    void setUp() {
        service = new QuestionService(questionMapper, subjectMapper, jdbcTemplate,
                objectMapper, new AnswerConfigValidator(objectMapper));
        subject = new Subject();
        subject.setId(SUBJECT_ID);
        subject.setName("Vue 3 与微信小程序");
        subject.setCode("VUE-MP");
        subject.setTeacherId(TEACHER_ID);
        subject.setStatus(1);
        when(subjectMapper.selectById(any())).thenReturn(subject);

        store = new HashMap<>();
        idSequence = new AtomicLong(0);
        when(questionMapper.insert(any(Question.class))).thenAnswer(invocation -> {
            Question question = invocation.getArgument(0);
            question.setId(idSequence.incrementAndGet());
            store.put(question.getId(), question);
            return 1;
        });
        when(questionMapper.selectById(any())).thenAnswer(invocation -> {
            Long id = invocation.getArgument(0);
            return store.get(id);
        });
        when(questionMapper.updateById(any(Question.class))).thenReturn(1);

        loginTeacher();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createAndDetailSupportAllSevenQuestionTypesFromFixtures() throws Exception {
        Map<String, String> fixtureTypes = new LinkedHashMap<>();
        fixtureTypes.put("single.json", "SINGLE");
        fixtureTypes.put("multiple.json", "MULTIPLE");
        fixtureTypes.put("judge.json", "JUDGE");
        fixtureTypes.put("fill.json", "FILL");
        fixtureTypes.put("short.json", "SHORT");
        fixtureTypes.put("media.json", "MEDIA");
        fixtureTypes.put("code.json", "CODE");

        long expectedId = 0;
        for (Map.Entry<String, String> entry : fixtureTypes.entrySet()) {
            QuestionRequest request = readFixture(entry.getKey());
            QuestionView view = service.create(request);
            expectedId++;

            QuestionType type = QuestionType.valueOf(entry.getValue());
            assertThat(view.id()).isEqualTo(expectedId);
            assertThat(view.type()).isEqualTo(type.name());
            assertThat(view.gradingMode()).isEqualTo(type.getGradingMode().name());
            assertThat(view.subjectName()).isEqualTo("Vue 3 与微信小程序");

            Question saved = store.get(expectedId);
            assertThat(saved.getType()).isEqualTo(type.name());
            assertThat(saved.getGradingMode()).isEqualTo(type.getGradingMode().name());
            assertThat(saved.getAnswer()).isNotBlank();
            assertThat(saved.getAnswer().length()).isLessThanOrEqualTo(255);

            if (type.isLegacyObjective()) {
                assertThat(saved.getAnswerConfig()).isNull();
                assertThat(view.answerConfig()).isNull();
                if (type != QuestionType.JUDGE) {
                    assertThat(view.options()).isNotEmpty();
                }
                assertThat(view.gradingMode()).isEqualTo("AUTO");
            } else {
                assertThat(saved.getAnswerConfig()).isNotBlank();
                assertThat(view.answerConfig()).isNotNull();
                assertThat(view.answerConfig().get("version").asInt()).isEqualTo(1);
                assertThat(view.options()).isEmpty();
                if (type == QuestionType.FILL) {
                    assertThat(saved.getGradingMode()).isEqualTo("AUTO");
                    assertThat(saved.getAnswer()).startsWith("1:reactive|响应式对象; 2:setup");
                    assertThat(view.answerConfig().get("whitespaceMode").asText()).isEqualTo("TRIM_COLLAPSE");
                } else {
                    assertThat(saved.getGradingMode()).isEqualTo("MANUAL");
                }
                if (type == QuestionType.MEDIA) {
                    assertThat(saved.getAnswer()).isEqualTo("多媒体作答，按评分要点人工阅卷");
                    assertThat(view.answerConfig().get("maxFileSizeMb").asInt()).isEqualTo(5);
                    assertThat(view.answerConfig().get("textRequired").asBoolean()).isTrue();
                }
                if (type == QuestionType.CODE) {
                    assertThat(saved.getAnswer()).isEqualTo("代码人工阅卷，无唯一答案");
                    assertThat(view.answerConfig().get("languages")).hasSize(5);
                    assertThat(view.answerConfig().get("ioExamples")).hasSize(2);
                }
            }
        }
        assertThat(store).hasSize(7);
    }

    @Test
    void updateCanSwitchQuestionTypeAndRewriteConfig() throws Exception {
        Question existing = seedQuestion(1L, QuestionType.SINGLE, "AUTO", null,
                List.of("{\"key\":\"A\",\"text\":\"a\"}", "{\"key\":\"B\",\"text\":\"b\"}"));
        existing.setOptions("[{\"key\":\"A\",\"text\":\"a\"},{\"key\":\"B\",\"text\":\"b\"}]");
        existing.setAnswer("A");
        store.put(1L, existing);

        QuestionRequest shortRequest = readFixture("short.json");
        QuestionView view = service.update(1L, shortRequest);

        Question updated = store.get(1L);
        assertThat(updated.getType()).isEqualTo("SHORT");
        assertThat(updated.getGradingMode()).isEqualTo("MANUAL");
        assertThat(updated.getOptions()).isNull();
        assertThat(updated.getAnswerConfig()).contains("\"version\":1");
        assertThat(view.type()).isEqualTo("SHORT");
        assertThat(view.answerConfig().get("rubric").asText()).contains("Object.defineProperty");
        assertThat(view.options()).isEmpty();
    }

    @Test
    void newTypeAnswerIsGeneratedByServerAndClientAnswerIsIgnored() throws Exception {
        ObjectNode node = (ObjectNode) objectMapper.readTree(
                new ClassPathResource("fixtures/v1.1/fill.json").getContentAsString(StandardCharsets.UTF_8));
        node.put("answer", "客户端伪造的答案摘要");

        QuestionRequest request = objectMapper.treeToValue(node, QuestionRequest.class);
        QuestionView view = service.create(request);

        Question saved = store.get(view.id());
        assertThat(saved.getAnswer()).startsWith("1:reactive|响应式对象; 2:setup");
        assertThat(saved.getAnswer()).isNotEqualTo("客户端伪造的答案摘要");
        assertThat(view.answer()).isEqualTo(saved.getAnswer());
    }

    @Test
    void legacyValidationAndGradingModeRulesAreEnforcedByService() throws Exception {
        QuestionRequest singleMissingAnswer = objectMapper.readValue("""
                {"subjectId":1,"type":"SINGLE","content":"题干",
                 "options":[{"key":"A","text":"a"},{"key":"B","text":"b"}],
                 "difficulty":1,"defaultScore":5}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(singleMissingAnswer), "标准答案不能为空");

        QuestionRequest legacyWithConfig = objectMapper.readValue("""
                {"subjectId":1,"type":"SINGLE","content":"题干",
                 "options":[{"key":"A","text":"a"},{"key":"B","text":"b"}],
                 "answer":"A","answerConfig":{"version":1},
                 "difficulty":1,"defaultScore":5}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(legacyWithConfig), "该题型不支持 answerConfig");

        QuestionRequest singleManual = objectMapper.readValue("""
                {"subjectId":1,"type":"SINGLE","gradingMode":"MANUAL","content":"题干",
                 "options":[{"key":"A","text":"a"},{"key":"B","text":"b"}],
                 "answer":"A","difficulty":1,"defaultScore":5}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(singleManual), "gradingMode 与题型不匹配");

        QuestionRequest shortAuto = objectMapper.readValue("""
                {"subjectId":1,"type":"SHORT","gradingMode":"AUTO","content":"题干",
                 "answerConfig":{"version":1,"referenceAnswer":"参考答案"},
                 "difficulty":1,"defaultScore":5}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(shortAuto), "gradingMode 与题型不匹配");

        QuestionRequest shortMissingConfig = objectMapper.readValue("""
                {"subjectId":1,"type":"SHORT","content":"题干","difficulty":1,"defaultScore":5}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(shortMissingConfig), "简答题/论述题必须提供 answerConfig");

        QuestionRequest shortWithOptions = objectMapper.readValue("""
                {"subjectId":1,"type":"SHORT","content":"题干",
                 "options":[{"key":"A","text":"a"},{"key":"B","text":"b"}],
                 "answerConfig":{"version":1,"referenceAnswer":"参考答案"},
                 "difficulty":1,"defaultScore":5}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(shortWithOptions), "该题型不支持选项");

        QuestionRequest invalidShortConfig = objectMapper.readValue("""
                {"subjectId":1,"type":"SHORT","content":"题干",
                 "answerConfig":{"version":1,"referenceAnswer":"参考答案","scoreOverride":100},
                 "difficulty":1,"defaultScore":5}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(invalidShortConfig), "不允许的字段：scoreOverride");
    }

    @Test
    void scoreDifficultyAndStatusBoundariesAreValidated() throws Exception {
        QuestionRequest zeroScore = objectMapper.readValue("""
                {"subjectId":1,"type":"JUDGE","content":"判断题","answer":"T","difficulty":1,"defaultScore":0}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(zeroScore), "默认分值必须大于 0");

        QuestionRequest tooLargeScore = objectMapper.readValue("""
                {"subjectId":1,"type":"JUDGE","content":"判断题","answer":"T","difficulty":1,"defaultScore":1000}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(tooLargeScore), "默认分值不能超过 999.99");

        QuestionRequest badDifficulty = objectMapper.readValue("""
                {"subjectId":1,"type":"JUDGE","content":"判断题","answer":"T","difficulty":6,"defaultScore":5}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(badDifficulty), "难度只能是 1-5");

        QuestionRequest badStatus = objectMapper.readValue("""
                {"subjectId":1,"type":"JUDGE","content":"判断题","answer":"T","difficulty":1,"defaultScore":5,"status":2}
                """, QuestionRequest.class);
        expectBusinessError(() -> service.create(badStatus), "题目状态只能是 0 或 1");

        QuestionRequest maxScore = objectMapper.readValue("""
                {"subjectId":1,"type":"JUDGE","content":"判断题","answer":"T","difficulty":5,"defaultScore":999.99,"status":0}
                """, QuestionRequest.class);
        QuestionView view = service.create(maxScore);
        assertThat(view.defaultScore()).isEqualByComparingTo("999.99");
        assertThat(view.status()).isZero();
        assertThat(view.answerConfig()).isNull();
    }

    @Test
    void disabledSubjectBlocksQuestionCreateUpdateAndStatusToggleButKeepsReadsAvailable() throws Exception {
        QuestionRequest request = readFixture("single.json");
        Question existing = seedQuestion(9L, QuestionType.JUDGE, "AUTO", null, List.of());
        existing.setContent("旧判断题");
        existing.setAnswer("T");
        store.put(9L, existing);
        subject.setStatus(0);

        expectBusinessError(() -> service.create(request), "课程已停用，不能在该课程下新建或修改题目");
        expectBusinessError(() -> service.update(9L, request), "课程已停用，不能在该课程下新建或修改题目");
        expectBusinessError(() -> service.updateStatus(9L, 0), "课程已停用，不能在该课程下新建或修改题目");
        assertThat(store).hasSize(1);

        QuestionView detail = service.detail(9L);
        assertThat(detail.id()).isEqualTo(9L);
        assertThat(detail.type()).isEqualTo("JUDGE");

        subject.setStatus(1);
        QuestionView created = service.create(request);
        assertThat(created.subjectId()).isEqualTo(SUBJECT_ID);
        assertThat(store).hasSize(2);
    }

    @Test
    void listTypeFilterAcceptsAllSevenTypesAndRejectsUnknownType() {
        Page<Question> emptyPage = new Page<>(1, 10, 0);
        emptyPage.setRecords(List.of());
        when(questionMapper.selectPage(any(), any())).thenReturn(emptyPage);

        for (QuestionType type : QuestionType.values()) {
            PageResult<QuestionView> result = service.list(1, 10, null, " " + type.name().toLowerCase() + " ",
                    null, null, null);
            assertThat(result.total()).isZero();
        }

        assertThatThrownBy(() -> service.list(1, 10, null, "FILL_BLANK", null, null, null))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("不支持的题型");
        assertThatThrownBy(() -> service.list(1, 10, null, null, null, 2, null))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("题目状态只能是 0 或 1");
        assertThatThrownBy(() -> service.list(1, 10, null, null, null, null, 6))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("题目难度只能是 1-5");
    }

    @Test
    void teacherOwnershipCheckIsNotBypassed() throws Exception {
        QuestionRequest request = readFixture("single.json");
        subject.setTeacherId(999L);
        expectBusinessError(() -> service.create(request), "课程不存在");
        subject.setTeacherId(TEACHER_ID);

        Question otherTeacherQuestion = seedQuestion(88L, QuestionType.SINGLE, "AUTO", null, List.of());
        otherTeacherQuestion.setCreatorId(999L);
        store.put(88L, otherTeacherQuestion);
        expectBusinessError(() -> service.detail(88L), "题目不存在");
    }

    private QuestionRequest readFixture(String filename) throws Exception {
        try (var input = new ClassPathResource("fixtures/v1.1/" + filename).getInputStream()) {
            return objectMapper.readValue(input, QuestionRequest.class);
        }
    }

    private Question seedQuestion(Long id, QuestionType type, String gradingMode, String answerConfig,
            List<String> ignoredOptions) {
        Question question = new Question();
        question.setId(id);
        question.setSubjectId(SUBJECT_ID);
        question.setCreatorId(TEACHER_ID);
        question.setType(type.name());
        question.setGradingMode(gradingMode);
        question.setContent("旧题干");
        question.setAnswerConfig(answerConfig);
        question.setAnalysis("");
        question.setDifficulty(2);
        question.setDefaultScore(new BigDecimal("5.00"));
        question.setStatus(1);
        return question;
    }

    private void expectBusinessError(Runnable action, String expectedMessage) {
        assertThatThrownBy(action::run)
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(expectedMessage);
    }

    private void loginTeacher() {
        LoginUser teacher = new LoginUser(TEACHER_ID, "teacher01", "张老师", "TEACHER");
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                teacher, null, List.of(new SimpleGrantedAuthority("ROLE_TEACHER"))));
    }
}