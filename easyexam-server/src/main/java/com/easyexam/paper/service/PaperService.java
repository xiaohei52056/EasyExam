package com.easyexam.paper.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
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
import com.easyexam.paper.dto.PaperQuestionRequest;
import com.easyexam.paper.dto.PaperQuestionView;
import com.easyexam.paper.dto.PaperRequest;
import com.easyexam.paper.dto.PaperView;
import com.easyexam.paper.entity.Paper;
import com.easyexam.paper.entity.PaperQuestion;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.paper.mapper.PaperQuestionMapper;
import com.easyexam.question.dto.QuestionOption;
import com.easyexam.question.entity.Question;
import com.easyexam.question.mapper.QuestionMapper;
import com.easyexam.security.SecurityUtils;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class PaperService {

    private static final Set<String> STATUSES = Set.of("DRAFT", "PUBLISHED", "CLOSED");

    private final PaperMapper paperMapper;
    private final PaperQuestionMapper paperQuestionMapper;
    private final QuestionMapper questionMapper;
    private final SubjectMapper subjectMapper;
    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public PaperService(PaperMapper paperMapper, PaperQuestionMapper paperQuestionMapper,
            QuestionMapper questionMapper, SubjectMapper subjectMapper,
            JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.paperMapper = paperMapper;
        this.paperQuestionMapper = paperQuestionMapper;
        this.questionMapper = questionMapper;
        this.subjectMapper = subjectMapper;
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public PageResult<PaperView> list(int page, int size, Long subjectId, String keyword, String status) {
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 100);
        String normalizedStatus = null;
        if (StringUtils.hasText(status)) {
            normalizedStatus = status.trim().toUpperCase(Locale.ROOT);
            if (!STATUSES.contains(normalizedStatus)) {
                throw new BusinessException(400, "试卷状态只能是 DRAFT、PUBLISHED 或 CLOSED");
            }
        }
        if (subjectId != null) {
            getOwnedSubject(subjectId);
        }

        var query = Wrappers.<Paper>lambdaQuery()
                .eq(Paper::getCreatorId, SecurityUtils.currentUserId());
        if (subjectId != null) {
            query.eq(Paper::getSubjectId, subjectId);
        }
        if (normalizedStatus != null) {
            query.eq(Paper::getStatus, normalizedStatus);
        }
        if (StringUtils.hasText(keyword)) {
            query.like(Paper::getTitle, keyword.trim());
        }
        query.orderByDesc(Paper::getCreatedAt).orderByDesc(Paper::getId);

        Page<Paper> result = paperMapper.selectPage(new Page<>(safePage, safeSize), query);
        Map<Long, String> names = loadSubjectNames(result.getRecords());
        List<PaperView> records = result.getRecords().stream()
                .map(paper -> toSummaryView(paper, names.get(paper.getSubjectId())))
                .toList();
        return new PageResult<>(result.getCurrent(), result.getSize(), result.getTotal(), records);
    }

    @Transactional(readOnly = true)
    public PaperView detail(Long id) {
        Paper paper = getOwned(id);
        Subject subject = subjectMapper.selectById(paper.getSubjectId());
        return toDetailView(paper, subject == null ? null : subject.getName());
    }

    @Transactional
    public PaperView create(PaperRequest request) {
        ensureSubjectActive(getOwnedSubject(request.subjectId()));
        NormalizedPaper normalized = normalize(request);
        Paper paper = new Paper();
        paper.setSubjectId(request.subjectId());
        apply(paper, normalized);
        paper.setCreatorId(SecurityUtils.currentUserId());
        paper.setStatus("DRAFT");
        paperMapper.insert(paper);
        saveLinks(paper.getId(), normalized.links());
        return detail(paper.getId());
    }

    @Transactional
    public PaperView update(Long id, PaperRequest request) {
        Paper paper = getOwned(id);
        ensureEditable(paper, false);
        ensureSubjectActive(getOwnedSubject(paper.getSubjectId()));
        Subject targetSubject = getOwnedSubject(request.subjectId());
        ensureSubjectActive(targetSubject);
        NormalizedPaper normalized = normalize(request);
        apply(paper, normalized);
        paper.setSubjectId(request.subjectId());
        paperMapper.updateById(paper);
        deleteLinks(id);
        saveLinks(id, normalized.links());
        return detail(id);
    }

    @Transactional
    public void delete(Long id) {
        Paper paper = getOwned(id);
        ensureEditable(paper, true);
        deleteLinks(id);
        paperMapper.deleteById(id);
    }

    private void ensureEditable(Paper paper, boolean forDelete) {
        if (!"DRAFT".equals(paper.getStatus())) {
            throw new BusinessException(409, "已发布的试卷不能修改或删除");
        }
        Integer publishedExams = jdbcTemplate.queryForObject("""
                SELECT COUNT(*) FROM exam
                WHERE paper_id = ? AND deleted = 0 AND status <> 'DRAFT'
                """, Integer.class, paper.getId());
        if (publishedExams != null && publishedExams > 0) {
            throw new BusinessException(409, "试卷已被发布考试引用，不能修改或删除");
        }
        if (forDelete) {
            Integer exams = jdbcTemplate.queryForObject("""
                    SELECT COUNT(*) FROM exam WHERE paper_id = ? AND deleted = 0
                    """, Integer.class, paper.getId());
            if (exams != null && exams > 0) {
                throw new BusinessException(409, "试卷已被考试引用，不能删除");
            }
        }
    }

    private Paper getOwned(Long id) {
        Paper paper = paperMapper.selectById(id);
        if (paper == null || !SecurityUtils.currentUserId().equals(paper.getCreatorId())) {
            throw new BusinessException(404, "试卷不存在");
        }
        getOwnedSubject(paper.getSubjectId());
        return paper;
    }

    private Subject getOwnedSubject(Long subjectId) {
        Subject subject = subjectMapper.selectById(subjectId);
        if (subject == null || !SecurityUtils.currentUserId().equals(subject.getTeacherId())) {
            throw new BusinessException(404, "课程不存在");
        }
        return subject;
    }

    private void ensureSubjectActive(Subject subject) {
        if (subject.getStatus() == null || subject.getStatus() != 1) {
            throw new BusinessException(409, "课程已停用，不能在该课程下新建或修改试卷");
        }
    }

    private NormalizedPaper normalize(PaperRequest request) {
        String title = request.title() == null ? "" : request.title().trim();
        if (title.isEmpty()) {
            throw new BusinessException(400, "试卷标题不能为空");
        }
        String description = request.description() == null ? "" : request.description().trim();
        int duration = request.durationMinutes() == null ? 60 : request.durationMinutes();
        if (duration < 1 || duration > 600) {
            throw new BusinessException(400, "考试时长应为 1-600 分钟");
        }
        if (request.questions() == null || request.questions().isEmpty()) {
            throw new BusinessException(400, "请至少选择一道题目");
        }

        Set<Long> ids = new LinkedHashSet<>();
        for (PaperQuestionRequest item : request.questions()) {
            if (item == null || item.questionId() == null) {
                throw new BusinessException(400, "题目不能为空");
            }
            if (!ids.add(item.questionId())) {
                throw new BusinessException(400, "试卷中不能重复选择同一道题目");
            }
        }
        Map<Long, Question> questionMap = questionMapper.selectByIds(ids).stream()
                .collect(java.util.stream.Collectors.toMap(Question::getId, question -> question));

        BigDecimal total = BigDecimal.ZERO;
        List<NormalizedLink> links = new java.util.ArrayList<>();
        int sortOrder = 1;
        for (PaperQuestionRequest item : request.questions()) {
            Question question = questionMap.get(item.questionId());
            if (question == null || !SecurityUtils.currentUserId().equals(question.getCreatorId())) {
                throw new BusinessException(404, "题目不存在");
            }
            if (!request.subjectId().equals(question.getSubjectId())) {
                throw new BusinessException(400, "题目不属于所选课程");
            }
            if (item.score() == null || item.score().compareTo(BigDecimal.ZERO) <= 0) {
                throw new BusinessException(400, "题目分值必须大于 0");
            }
            BigDecimal score = item.score().setScale(2, RoundingMode.HALF_UP);
            total = total.add(score);
            links.add(new NormalizedLink(question.getId(), score, sortOrder++));
        }
        total = total.setScale(2, RoundingMode.HALF_UP);
        if (total.compareTo(new BigDecimal("9999.99")) > 0) {
            throw new BusinessException(400, "试卷总分不能超过 9999.99");
        }
        return new NormalizedPaper(title, description, duration, total, links.size(), links);
    }

    private void apply(Paper paper, NormalizedPaper normalized) {
        paper.setTitle(normalized.title());
        paper.setDescription(normalized.description());
        paper.setDurationMinutes(normalized.durationMinutes());
        paper.setTotalScore(normalized.totalScore());
        paper.setQuestionCount(normalized.questionCount());
    }

    private void saveLinks(Long paperId, List<NormalizedLink> links) {
        for (NormalizedLink link : links) {
            PaperQuestion relation = new PaperQuestion();
            relation.setPaperId(paperId);
            relation.setQuestionId(link.questionId());
            relation.setScore(link.score());
            relation.setSortOrder(link.sortOrder());
            paperQuestionMapper.insert(relation);
        }
    }

    private void deleteLinks(Long paperId) {
        paperQuestionMapper.delete(Wrappers.<PaperQuestion>lambdaQuery().eq(PaperQuestion::getPaperId, paperId));
    }

    private Map<Long, String> loadSubjectNames(List<Paper> papers) {
        Set<Long> ids = papers.stream().map(Paper::getSubjectId).collect(java.util.stream.Collectors.toSet());
        Map<Long, String> names = new LinkedHashMap<>();
        if (ids.isEmpty()) {
            return names;
        }
        subjectMapper.selectByIds(ids).forEach(subject -> names.put(subject.getId(), subject.getName()));
        return names;
    }

    private PaperView toSummaryView(Paper paper, String subjectName) {
        return new PaperView(
                paper.getId(),
                paper.getSubjectId(),
                subjectName,
                paper.getTitle(),
                paper.getDescription(),
                paper.getTotalScore(),
                paper.getQuestionCount(),
                paper.getDurationMinutes(),
                paper.getCreatorId(),
                paper.getStatus(),
                paper.getCreatedAt(),
                paper.getUpdatedAt(),
                null
        );
    }

    private PaperView toDetailView(Paper paper, String subjectName) {
        List<PaperQuestion> relations = paperQuestionMapper.selectList(
                Wrappers.<PaperQuestion>lambdaQuery()
                        .eq(PaperQuestion::getPaperId, paper.getId())
                        .orderByAsc(PaperQuestion::getSortOrder));
        List<PaperQuestionView> questions;
        if (relations.isEmpty()) {
            questions = List.of();
        } else {
            Set<Long> questionIds = relations.stream().map(PaperQuestion::getQuestionId)
                    .collect(java.util.stream.Collectors.toSet());
            Map<Long, Question> questionMap = questionMapper.selectByIds(questionIds).stream()
                    .collect(java.util.stream.Collectors.toMap(Question::getId, question -> question));
            questions = relations.stream().map(relation -> {
                Question question = questionMap.get(relation.getQuestionId());
                if (question == null) {
                    throw new BusinessException(409, "试卷包含已删除题目，请重新编辑试卷");
                }
                return new PaperQuestionView(
                        question.getId(),
                        question.getType(),
                        question.getContent(),
                        parseOptions(question.getOptions()),
                        question.getAnswer(),
                        question.getAnalysis(),
                        question.getDifficulty(),
                        question.getDefaultScore(),
                        relation.getScore(),
                        relation.getSortOrder()
                );
            }).toList();
        }
        return new PaperView(
                paper.getId(),
                paper.getSubjectId(),
                subjectName,
                paper.getTitle(),
                paper.getDescription(),
                paper.getTotalScore(),
                paper.getQuestionCount(),
                paper.getDurationMinutes(),
                paper.getCreatorId(),
                paper.getStatus(),
                paper.getCreatedAt(),
                paper.getUpdatedAt(),
                questions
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

    private record NormalizedLink(Long questionId, BigDecimal score, Integer sortOrder) {
    }

    private record NormalizedPaper(
            String title,
            String description,
            Integer durationMinutes,
            BigDecimal totalScore,
            Integer questionCount,
            List<NormalizedLink> links
    ) {
    }
}
