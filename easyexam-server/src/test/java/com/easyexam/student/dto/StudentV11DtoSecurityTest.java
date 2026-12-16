package com.easyexam.student.dto;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.question.domain.AnswerConfigValidator;
import com.easyexam.question.dto.QuestionOption;
import com.easyexam.student.service.StudentQuestionConfigService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * V1.1 学生端 DTO 白名单安全测试：七题型题目 DTO 不得携带标准答案、参考答案、评分细则、
 * 填空题可接受答案集合以及任何服务端存储路径。
 */
class StudentV11DtoSecurityTest {

    private static final String SECRET_ACCEPT = "ACCEPT_SECRET_ALPHA";
    private static final String SECRET_REFERENCE = "REFERENCE_SECRET_BETA";
    private static final String SECRET_RUBRIC = "RUBRIC_SECRET_GAMMA";
    private static final String SECRET_STANDARD = "STANDARD_ANSWER_DELTA";
    private static final String SECRET_STORED_PATH = "/var/secret/stored/path.png";

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private final StudentQuestionConfigService configService = new StudentQuestionConfigService(
            objectMapper, new AnswerConfigValidator(objectMapper));

    @Test
    void fillSafeProjectionExposesShapeButNotAcceptAnswers() throws Exception {
        PaperSnapshotItem item = item(4L, "FILL", SECRET_STANDARD, "AUTO", """
                {"version":1,"blanks":[
                  {"no":1,"acceptAnswers":["%s","备选"],"ignoreCase":true},
                  {"no":2,"acceptAnswers":["答案2"],"ignoreCase":false}
                ],"scoring":"PER_BLANK","whitespaceMode":"TRIM"}
                """.formatted(SECRET_ACCEPT));
        JsonNode safe = configService.projectSafeConfig(item);
        String json = objectMapper.writeValueAsString(safe);
        assertThat(json).contains("blankCount", "blanks", "ignoreCase", "PER_BLANK", "TRIM");
        assertThat(json).doesNotContain(SECRET_ACCEPT, "备选", "答案2", "acceptAnswers");
        assertThat(safe.get("blankCount").asInt()).isEqualTo(2);
    }

    @Test
    void shortSafeProjectionHidesReferenceAnswerAndRubric() throws Exception {
        PaperSnapshotItem item = item(5L, "SHORT", SECRET_STANDARD, "MANUAL", """
                {"version":1,"referenceAnswer":"%s","rubric":"%s","minWords":5,"maxWords":50}
                """.formatted(SECRET_REFERENCE, SECRET_RUBRIC));
        JsonNode safe = configService.projectSafeConfig(item);
        String json = objectMapper.writeValueAsString(safe);
        assertThat(json).contains("minWords", "maxWords", "5000");
        assertThat(json).doesNotContain(SECRET_REFERENCE, SECRET_RUBRIC, "referenceAnswer", "rubric");
    }

    @Test
    void mediaSafeProjectionHidesReferenceAnswerAndRubric() throws Exception {
        PaperSnapshotItem item = item(6L, "MEDIA", SECRET_STANDARD, "MANUAL", """
                {"version":1,"instruction":"上传实验截图","allowedKinds":["IMAGE","DOC"],"maxCount":2,
                 "maxFileSizeMb":5,"textRequired":true,"maxTextLength":200,
                 "referenceAnswer":"%s","rubric":"%s"}
                """.formatted(SECRET_REFERENCE, SECRET_RUBRIC));
        JsonNode safe = configService.projectSafeConfig(item);
        String json = objectMapper.writeValueAsString(safe);
        assertThat(json).contains("上传实验截图", "IMAGE", "DOC", "maxCount", "textRequired");
        assertThat(json).doesNotContain(SECRET_REFERENCE, SECRET_RUBRIC, "referenceAnswer", "rubric");
    }

    @Test
    void codeSafeProjectionHidesReferenceAnswerAndRubric() throws Exception {
        PaperSnapshotItem item = item(7L, "CODE", SECRET_STANDARD, "MANUAL", """
                {"version":1,"languages":["JAVA","PYTHON"],"starterCode":"class Main {}",
                 "ioExamples":[{"input":"1","output":"2","explanation":"示例"}],
                 "referenceAnswer":"%s","rubric":"%s"}
                """.formatted(SECRET_REFERENCE, SECRET_RUBRIC));
        JsonNode safe = configService.projectSafeConfig(item);
        String json = objectMapper.writeValueAsString(safe);
        assertThat(json).contains("JAVA", "PYTHON", "starterCode", "ioExamples", "20000");
        assertThat(json).doesNotContain(SECRET_REFERENCE, SECRET_RUBRIC, "referenceAnswer", "rubric");
    }

    @Test
    void legacyQuestionTypesNeverReceiveAnswerConfig() throws Exception {
        for (String type : List.of("SINGLE", "MULTIPLE", "JUDGE")) {
            PaperSnapshotItem item = item(1L, type, SECRET_STANDARD, "AUTO", null);
            assertThat(configService.projectSafeConfig(item)).isNull();
        }
        PaperSnapshotItem withInvalidConfig = item(1L, "SINGLE", SECRET_STANDARD, "AUTO", "{\"secret\":\"" + SECRET_REFERENCE + "\"}");
        assertThat(configService.projectSafeConfig(withInvalidConfig)).isNull();
    }

    @Test
    void invalidNewTypeConfigProjectsToNullInsteadOfLeakingRawJson() throws Exception {
        PaperSnapshotItem invalidFill = item(4L, "FILL", SECRET_STANDARD, "AUTO",
                "{\"version\":1,\"blanks\":[],\"secret\":\"" + SECRET_REFERENCE + "\"}");
        assertThat(configService.projectSafeConfig(invalidFill)).isNull();
        PaperSnapshotItem invalidShort = item(5L, "SHORT", SECRET_STANDARD, "MANUAL",
                "{\"version\":1,\"referenceAnswer\":\"" + SECRET_REFERENCE + "\",\"minWords\":10,\"maxWords\":2}");
        assertThat(configService.projectSafeConfig(invalidShort)).isNull();
    }

    @Test
    void paperQuestionDtosForAllSevenTypesContainNoSecrets() throws Exception {
        List<PaperSnapshotItem> snapshot = List.of(
                item(1L, "SINGLE", SECRET_STANDARD, "AUTO", null),
                item(2L, "MULTIPLE", SECRET_STANDARD, "AUTO", null),
                item(3L, "JUDGE", SECRET_STANDARD, "AUTO", null),
                item(4L, "FILL", SECRET_STANDARD, "AUTO", """
                        {"version":1,"blanks":[{"no":1,"acceptAnswers":["%s"],"ignoreCase":true}],
                         "scoring":"ALL_OR_NOTHING","whitespaceMode":"TRIM_COLLAPSE"}
                        """.formatted(SECRET_ACCEPT)),
                item(5L, "SHORT", SECRET_STANDARD, "MANUAL", """
                        {"version":1,"referenceAnswer":"%s","rubric":"%s","minWords":0,"maxWords":100}
                        """.formatted(SECRET_REFERENCE, SECRET_RUBRIC)),
                item(6L, "MEDIA", SECRET_STANDARD, "MANUAL", """
                        {"version":1,"instruction":"上传","allowedKinds":["IMAGE"],"maxCount":1,
                         "maxFileSizeMb":5,"textRequired":false,"maxTextLength":100,
                         "referenceAnswer":"%s","rubric":"%s"}
                        """.formatted(SECRET_REFERENCE, SECRET_RUBRIC)),
                item(7L, "CODE", SECRET_STANDARD, "MANUAL", """
                        {"version":1,"languages":["JAVA"],"starterCode":"","ioExamples":[],
                         "referenceAnswer":"%s","rubric":"%s"}
                        """.formatted(SECRET_REFERENCE, SECRET_RUBRIC)));
        for (int index = 0; index < snapshot.size(); index++) {
            PaperSnapshotItem source = snapshot.get(index);
            boolean manual = index >= 4;
            StudentPaperQuestion dto = new StudentPaperQuestion(
                    source.questionId(), source.type(), source.content(), source.options(), source.score(),
                    source.sortOrder(), index == 0 ? "A" : "", !"".equals(index == 0 ? "A" : ""),
                    manual ? "MANUAL" : "AUTO",
                    configService.projectSafeConfig(source),
                    manual ? "我的作答文本" : null,
                    null,
                    index == 5 ? List.of(new StudentAttachmentView("f_0123456789abcdef0123456789abcdef",
                            "IMAGE", "shot.png", "image/png", 1024L)) : List.of(),
                    manual ? "PENDING_MANUAL" : "AUTO_GRADED");
            String json = objectMapper.writeValueAsString(dto);
            assertThat(json).as(source.type())
                    .doesNotContain(SECRET_STANDARD, SECRET_ACCEPT, SECRET_REFERENCE, SECRET_RUBRIC,
                            "acceptAnswers", "referenceAnswer", "rubric", "storedPath", "sha256", "uploaderId");
            assertThat(json).doesNotContain("\"answer\":");
            if (index < 3) {
                assertThat(dto.answerConfig()).isNull();
            }
            if (index == 5) {
                assertThat(json).contains("f_0123456789abcdef0123456789abcdef", "shot.png", "image/png");
            }
        }
    }

    @Test
    void legacyDtosRemainSerializableWithV10Constructors() throws Exception {
        StudentPaperQuestion legacyQuestion = new StudentPaperQuestion(1L, "SINGLE", "题", List.of(
                new QuestionOption("A", "a")), BigDecimal.TEN, 1, "A", true);
        assertThat(objectMapper.writeValueAsString(legacyQuestion)).doesNotContain(SECRET_STANDARD);
        StudentResult legacyResult = new StudentResult(1L, 2L, "考试", "SUBMITTED", null, null, null,
                BigDecimal.TEN, BigDecimal.TEN, 1, 0, 0, 1);
        assertThat(legacyResult.gradingStatus()).isEqualTo("AUTO_COMPLETED");
        assertThat(legacyResult.releaseStatus()).isEqualTo("PUBLISHED");
        assertThat(legacyResult.hasManualQuestions()).isFalse();
        StudentExamSummary legacySummary = new StudentExamSummary(1L, "考试", "试卷", "课程", null, null, 60,
                BigDecimal.TEN, 1, "PUBLISHED", "AVAILABLE", null, null, null, null);
        assertThat(legacySummary.gradingStatus()).isNull();
        StudentReviewDetail legacyReview = new StudentReviewDetail(1L, 2L, "考试", "学生", BigDecimal.TEN,
                BigDecimal.TEN, 1, 0, 0, 1, null, "COMPLETED", List.of());
        assertThat(legacyReview.releaseStatus()).isEqualTo("PUBLISHED");
        StudentReviewQuestion reviewQuestion = new StudentReviewQuestion(1L, 1, "SINGLE", "题", List.of(),
                "A", "A", true, BigDecimal.TEN, BigDecimal.TEN, "解析", "CORRECT");
        assertThat(reviewQuestion.gradingMode()).isNull();
        StudentSavedAnswer savedAnswer = new StudentSavedAnswer(1L, "A", true);
        assertThat(savedAnswer.attachmentKeys()).isEmpty();
    }

    private PaperSnapshotItem item(Long id, String type, String answer, String gradingMode, String configJson)
            throws Exception {
        return new PaperSnapshotItem(id, type, type + " 题", List.of(
                new QuestionOption("A", "选项 A"), new QuestionOption("B", "选项 B")),
                answer, "解析", 1, new BigDecimal("5"), id.intValue(), gradingMode,
                configJson == null ? null : objectMapper.readTree(configJson));
    }
}