package com.easyexam.question.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.common.BusinessException;
import com.easyexam.common.PageResult;
import com.easyexam.question.dto.QuestionOption;
import com.easyexam.question.dto.QuestionRequest;
import com.easyexam.question.dto.QuestionView;
import com.easyexam.question.entity.Question;
import com.easyexam.question.mapper.QuestionMapper;
import com.easyexam.security.SecurityUtils;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class QuestionService {

    private static final Set<String> TYPES = Set.of("SINGLE", "MULTIPLE", "JUDGE");

    private final QuestionMapper questionMapper;
    private final SubjectMapper subjectMapper;
    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public QuestionService(QuestionMapper questionMapper, SubjectMapper subjectMapper,
            JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.questionMapper = questionMapper;
        this.subjectMapper = subjectMapper;
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public PageResult<QuestionView> list(int page, int size, Long subjectId, String type,
            String keyword, Integer status, Integer difficulty) {
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 100);
        if (status != null && status != 0 && status != 1) {
            throw new BusinessException(400, "题目状态只能是 0 或 1");
        }
        if (difficulty != null && (difficulty < 1 || difficulty > 5)) {
            throw new BusinessException(400, "题目难度只能是 1-5");
        }
        String normalizedType = null;
        if (StringUtils.hasText(type)) {
            normalizedType = type.trim().toUpperCase(Locale.ROOT);
            if (!TYPES.contains(normalizedType)) {
                throw new BusinessException(400, "题型只能是 SINGLE、MULTIPLE 或 JUDGE");
            }
        }
        if (subjectId != null) {
            getOwnedSubject(subjectId);
        }

        var query = Wrappers.<Question>lambdaQuery()
                .eq(Question::getCreatorId, SecurityUtils.currentUserId());
        if (subjectId != null) {
            query.eq(Question::getSubjectId, subjectId);
        }
        if (normalizedType != null) {
            query.eq(Question::getType, normalizedType);
        }
        if (status != null) {
            query.eq(Question::getStatus, status);
        }
        if (difficulty != null) {
            query.eq(Question::getDifficulty, difficulty);
        }
        if (StringUtils.hasText(keyword)) {
            query.like(Question::getContent, keyword.trim());
        }
        query.orderByDesc(Question::getCreatedAt).orderByDesc(Question::getId);

        Page<Question> result = questionMapper.selectPage(new Page<>(safePage, safeSize), query);
        Map<Long, String> subjectNames = loadSubjectNames(result.getRecords());
        List<QuestionView> records = result.getRecords().stream()
                .map(question -> toView(question, subjectNames.get(question.getSubjectId())))
                .toList();
        return new PageResult<>(result.getCurrent(), result.getSize(), result.getTotal(), records);
    }

    @Transactional(readOnly = true)
    public QuestionView detail(Long id) {
        Question question = getOwned(id);
        Subject subject = subjectMapper.selectById(question.getSubjectId());
        return toView(question, subject == null ? null : subject.getName());
    }

    @Transactional
    public QuestionView create(QuestionRequest request) {
        getOwnedSubject(request.subjectId());
        NormalizedQuestion normalized = normalize(request);
        Question question = new Question();
        apply(question, request.subjectId(), normalized);
        question.setCreatorId(SecurityUtils.currentUserId());
        questionMapper.insert(question);
        return detail(question.getId());
    }

    @Transactional
    public QuestionView update(Long id, QuestionRequest request) {
        Question question = getOwned(id);
        getOwnedSubject(request.subjectId());
        NormalizedQuestion normalized = normalize(request);
        apply(question, request.subjectId(), normalized);
        questionMapper.updateById(question);
        return detail(id);
    }

    @Transactional
    public QuestionView updateStatus(Long id, Integer status) {
        if (status == null || (status != 0 && status != 1)) {
            throw new BusinessException(400, "题目状态只能是 0 或 1");
        }
        Question question = getOwned(id);
        question.setStatus(status);
        questionMapper.updateById(question);
        return detail(id);
    }

    @Transactional
    public void delete(Long id) {
        getOwned(id);
        Integer references = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM paper_question WHERE question_id = ?", Integer.class, id);
        if (references != null && references > 0) {
            throw new BusinessException(409, "题目已被试卷引用，不能删除，请改为停用");
        }
        questionMapper.deleteById(id);
    }

    private Question getOwned(Long id) {
        Question question = questionMapper.selectById(id);
        if (question == null || !SecurityUtils.currentUserId().equals(question.getCreatorId())) {
            throw new BusinessException(404, "题目不存在");
        }
        getOwnedSubject(question.getSubjectId());
        return question;
    }

    private Subject getOwnedSubject(Long subjectId) {
        Subject subject = subjectMapper.selectById(subjectId);
        if (subject == null || !SecurityUtils.currentUserId().equals(subject.getTeacherId())) {
            throw new BusinessException(404, "课程不存在");
        }
        return subject;
    }

    private Map<Long, String> loadSubjectNames(List<Question> questions) {
        Set<Long> ids = questions.stream().map(Question::getSubjectId).collect(java.util.stream.Collectors.toSet());
        Map<Long, String> names = new LinkedHashMap<>();
        if (ids.isEmpty()) {
            return names;
        }
        subjectMapper.selectByIds(ids).forEach(subject -> names.put(subject.getId(), subject.getName()));
        return names;
    }

    private QuestionView toView(Question question, String subjectName) {
        return new QuestionView(
                question.getId(),
                question.getSubjectId(),
                subjectName,
                question.getType(),
                question.getContent(),
                parseOptions(question.getOptions()),
                question.getAnswer(),
                question.getAnalysis(),
                question.getDifficulty(),
                question.getDefaultScore(),
                question.getCreatorId(),
                question.getStatus(),
                question.getCreatedAt(),
                question.getUpdatedAt()
        );
    }

    private List<QuestionOption> parseOptions(String options) {
        if (!StringUtils.hasText(options)) {
            return List.of();
        }
        try {
            return objectMapper.readValue(options, new TypeReference<List<QuestionOption>>() {
            });
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "题目选项数据异常");
        }
    }

    private NormalizedQuestion normalize(QuestionRequest request) {
        String type = request.type() == null ? "" : request.type().trim().toUpperCase(Locale.ROOT);
        if (!TYPES.contains(type)) {
            throw new BusinessException(400, "题型只能是 SINGLE、MULTIPLE 或 JUDGE");
        }
        String content = request.content() == null ? "" : request.content().trim();
        if (content.isEmpty()) {
            throw new BusinessException(400, "题干不能为空");
        }
        if (request.defaultScore() == null || request.defaultScore().compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(400, "默认分值必须大于 0");
        }
        BigDecimal score = request.defaultScore().setScale(2, RoundingMode.HALF_UP);
        if (score.compareTo(new BigDecimal("999.99")) > 0) {
            throw new BusinessException(400, "默认分值不能超过 999.99");
        }

        String answer;
        String optionsJson = null;
        if ("JUDGE".equals(type)) {
            answer = QuestionAnswerNormalizer.normalizeJudge(request.answer());
        } else {
            List<QuestionOption> options = QuestionAnswerNormalizer.normalizeOptions(request.options());
            Set<String> keys = options.stream().map(QuestionOption::key)
                    .collect(java.util.stream.Collectors.toSet());
            answer = "SINGLE".equals(type)
                    ? QuestionAnswerNormalizer.normalizeSingle(request.answer(), keys)
                    : QuestionAnswerNormalizer.normalizeMultiple(request.answer(), keys);
            try {
                optionsJson = objectMapper.writeValueAsString(options);
            } catch (JsonProcessingException exception) {
                throw new BusinessException(400, "题目选项格式不正确");
            }
        }

        String analysis = request.analysis() == null ? "" : request.analysis().trim();
        int status = request.status() == null ? 1 : request.status();
        return new NormalizedQuestion(type, content, optionsJson, answer, analysis,
                request.difficulty(), score, status);
    }

    private void apply(Question question, Long subjectId, NormalizedQuestion normalized) {
        question.setSubjectId(subjectId);
        question.setType(normalized.type());
        question.setContent(normalized.content());
        question.setOptions(normalized.optionsJson());
        question.setAnswer(normalized.answer());
        question.setAnalysis(normalized.analysis());
        question.setDifficulty(normalized.difficulty());
        question.setDefaultScore(normalized.defaultScore());
        question.setStatus(normalized.status());
    }

    private record NormalizedQuestion(
            String type,
            String content,
            String optionsJson,
            String answer,
            String analysis,
            Integer difficulty,
            BigDecimal defaultScore,
            Integer status
    ) {
    }
}
