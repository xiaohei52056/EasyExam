package com.easyexam.student.service;

import java.util.List;

import org.springframework.stereotype.Service;

import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.question.domain.AnswerConfigValidator;
import com.easyexam.question.domain.CodeAnswerConfig;
import com.easyexam.question.domain.FillAnswerConfig;
import com.easyexam.question.domain.MediaAnswerConfig;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.question.domain.ShortAnswerConfig;
import com.easyexam.question.domain.ValidatedAnswerConfig;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * 学生端题型配置白名单投影与配置解析。
 *
 * <p>所有下发给学生的 answerConfig 均由此处按题型逐字段重建，绝不直接透传快照配置，
 * 从而确保 acceptAnswers / referenceAnswer / rubric 等机密字段不会泄漏。</p>
 */
@Service
public class StudentQuestionConfigService {

    public static final int SHORT_MAX_LENGTH = 5000;
    public static final int CODE_MAX_LENGTH = 20000;
    public static final int FILL_BLANK_VALUE_MAX_LENGTH = 200;
    public static final int MEDIA_QUESTION_TOTAL_MAX_BYTES = 60 * 1024 * 1024;
    public static final int MEDIA_EXAM_RECORD_TOTAL_MAX_BYTES = 200 * 1024 * 1024;

    private final ObjectMapper objectMapper;
    private final AnswerConfigValidator answerConfigValidator;

    public StudentQuestionConfigService(ObjectMapper objectMapper, AnswerConfigValidator answerConfigValidator) {
        this.objectMapper = objectMapper;
        this.answerConfigValidator = answerConfigValidator;
    }

    public FillAnswerConfig requireFill(PaperSnapshotItem item) {
        return parseValidated(item, QuestionType.FILL, FillAnswerConfig.class);
    }

    public ShortAnswerConfig requireShort(PaperSnapshotItem item) {
        return parseValidated(item, QuestionType.SHORT, ShortAnswerConfig.class);
    }

    public MediaAnswerConfig requireMedia(PaperSnapshotItem item) {
        return parseValidated(item, QuestionType.MEDIA, MediaAnswerConfig.class);
    }

    public CodeAnswerConfig requireCode(PaperSnapshotItem item) {
        return parseValidated(item, QuestionType.CODE, CodeAnswerConfig.class);
    }

    /**
     * 安全配置白名单投影。旧三题型与无法解析的配置返回 null（不泄漏原始配置）。
     */
    public JsonNode projectSafeConfig(PaperSnapshotItem item) {
        if (item == null) {
            return null;
        }
        QuestionType type = QuestionType.fromCodeOrNull(item.type());
        if (type == null || type.isLegacyObjective()) {
            return null;
        }
        try {
            return switch (type) {
                case FILL -> safeFill(requireFill(item));
                case SHORT -> safeShort(requireShort(item));
                case MEDIA -> safeMedia(requireMedia(item));
                case CODE -> safeCode(requireCode(item));
                default -> null;
            };
        } catch (RuntimeException exception) {
            return null;
        }
    }

    private <T> T parseValidated(PaperSnapshotItem item, QuestionType expectedType, Class<T> targetType) {
        if (item == null) {
            throw new BusinessException(409, "题目配置异常，请联系教师");
        }
        QuestionType actualType = QuestionType.fromCodeOrNull(item.type());
        if (actualType != expectedType) {
            throw new BusinessException(409, "题目配置异常，请联系教师");
        }
        try {
            ValidatedAnswerConfig validated = answerConfigValidator.validate(expectedType, item.answerConfig());
            if (validated == null || validated.config() == null) {
                throw new BusinessException(409, "题目配置异常，请联系教师");
            }
            return objectMapper.treeToValue(validated.config(), targetType);
        } catch (BusinessException | JsonProcessingException exception) {
            throw new BusinessException(409, "题目配置异常，请联系教师");
        } catch (RuntimeException exception) {
            throw new BusinessException(409, "题目配置异常，请联系教师");
        }
    }

    private ObjectNode safeFill(FillAnswerConfig config) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("version", config.version());
        node.put("blankCount", config.blanks().size());
        ArrayNode blanks = node.putArray("blanks");
        for (FillAnswerConfig.Blank blank : config.blanks()) {
            ObjectNode blankNode = blanks.addObject();
            blankNode.put("no", blank.no());
            blankNode.put("ignoreCase", blank.ignoreCase());
        }
        node.put("scoring", config.scoring() == null
                ? FillAnswerConfig.Scoring.ALL_OR_NOTHING.name() : config.scoring().name());
        node.put("whitespaceMode", config.whitespaceMode() == null
                ? FillAnswerConfig.WhitespaceMode.TRIM_COLLAPSE.name() : config.whitespaceMode().name());
        return node;
    }

    private ObjectNode safeShort(ShortAnswerConfig config) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("version", config.version());
        node.put("minWords", config.minWords());
        node.put("maxWords", config.maxWords());
        node.put("maxLength", SHORT_MAX_LENGTH);
        return node;
    }

    private ObjectNode safeMedia(MediaAnswerConfig config) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("version", config.version());
        node.put("instruction", config.instruction());
        ArrayNode kinds = node.putArray("allowedKinds");
        List<MediaAnswerConfig.MediaKind> allowedKinds = config.allowedKinds();
        for (MediaAnswerConfig.MediaKind kind : allowedKinds) {
            kinds.add(kind.name());
        }
        node.put("maxCount", config.maxCount());
        node.put("maxFileSizeMb", config.maxFileSizeMb());
        node.put("textRequired", config.textRequired());
        node.put("maxTextLength", config.maxTextLength());
        return node;
    }

    private ObjectNode safeCode(CodeAnswerConfig config) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("version", config.version());
        ArrayNode languages = node.putArray("languages");
        for (CodeAnswerConfig.CodeLanguage language : config.languages()) {
            languages.add(language.name());
        }
        node.put("starterCode", config.starterCode() == null ? "" : config.starterCode());
        ArrayNode examples = node.putArray("ioExamples");
        for (CodeAnswerConfig.IoExample example : config.ioExamples()) {
            ObjectNode exampleNode = examples.addObject();
            exampleNode.put("input", example.input());
            exampleNode.put("output", example.output());
            exampleNode.put("explanation", example.explanation() == null ? "" : example.explanation());
        }
        node.put("maxLength", CODE_MAX_LENGTH);
        return node;
    }
}