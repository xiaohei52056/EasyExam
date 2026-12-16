package com.easyexam.student.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.common.BusinessException;
import com.easyexam.common.ExamTimeoutSubmittedException;
import com.easyexam.common.PageResult;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.file.entity.AnswerAttachment;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.service.FileStorageService;
import com.easyexam.paper.entity.Paper;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.question.domain.CodeAnswerConfig;
import com.easyexam.question.domain.FillAnswerConfig;
import com.easyexam.question.domain.MediaAnswerConfig;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.question.domain.ShortAnswerConfig;
import com.easyexam.security.LoginUser;
import com.easyexam.security.SecurityUtils;
import com.easyexam.student.dto.StudentAnswerSaveRequest;
import com.easyexam.student.dto.StudentAnswerSaveResult;
import com.easyexam.student.dto.StudentAttachmentView;
import com.easyexam.student.dto.StudentExamDetail;
import com.easyexam.student.dto.StudentExamPaper;
import com.easyexam.student.dto.StudentExamSummary;
import com.easyexam.student.dto.StudentFillBlankResult;
import com.easyexam.student.dto.StudentPaperQuestion;
import com.easyexam.student.dto.StudentResult;
import com.easyexam.student.dto.StudentReviewDetail;
import com.easyexam.student.dto.StudentReviewQuestion;
import com.easyexam.student.dto.StudentSavedAnswer;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

@Service
public class StudentExamService {

    private static final Logger log = LoggerFactory.getLogger(StudentExamService.class);

    private static final String IN_PROGRESS = "IN_PROGRESS";
    private static final String SUBMITTED = "SUBMITTED";
    private static final String TIMEOUT_SUBMITTED = "TIMEOUT_SUBMITTED";

    private static final String GRADING_AUTO_COMPLETED = "AUTO_COMPLETED";
    private static final String GRADING_PENDING_MANUAL = "PENDING_MANUAL";
    private static final String GRADING_COMPLETED = "COMPLETED";
    private static final String RELEASE_NOT_READY = "NOT_READY";
    private static final String RELEASE_PUBLISHED = "PUBLISHED";

    private static final String ANSWER_AUTO_GRADED = "AUTO_GRADED";
    private static final String ANSWER_PENDING_MANUAL = "PENDING_MANUAL";

    private static final int MEDIA_MAX_COUNT_HARD_LIMIT = 3;
    private static final int FILL_BLANK_VALUE_MAX_LENGTH = 200;
    private static final int SHORT_MAX_LENGTH = 5000;
    private static final int CODE_MAX_LENGTH = 20000;
    private static final long MEDIA_QUESTION_MAX_BYTES = 60L * 1024L * 1024L;
    private static final long MEDIA_EXAM_RECORD_MAX_BYTES = 200L * 1024L * 1024L;

    private final ExamMapper examMapper;
    private final PaperMapper paperMapper;
    private final SubjectMapper subjectMapper;
    private final ExamRecordMapper examRecordMapper;
    private final AnswerRecordMapper answerRecordMapper;
    private final FileStorageService fileStorageService;
    private final StudentQuestionConfigService questionConfigService;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    public StudentExamService(ExamMapper examMapper, PaperMapper paperMapper, SubjectMapper subjectMapper,
            ExamRecordMapper examRecordMapper, AnswerRecordMapper answerRecordMapper,
            FileStorageService fileStorageService, StudentQuestionConfigService questionConfigService,
            ObjectMapper objectMapper, Clock clock) {
        this.examMapper = examMapper;
        this.paperMapper = paperMapper;
        this.subjectMapper = subjectMapper;
        this.examRecordMapper = examRecordMapper;
        this.answerRecordMapper = answerRecordMapper;
        this.fileStorageService = fileStorageService;
        this.questionConfigService = questionConfigService;
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    /**
     * 考试大厅。只返回 PUBLISHED 考试，并按当前学生的记录计算状态。
     */
    @Transactional
    public PageResult<StudentExamSummary> listExams(int page, int size) {
        LoginUser student = requireStudent();
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 50);
        Page<Exam> result = examMapper.selectPage(new Page<>(safePage, safeSize),
                Wrappers.<Exam>lambdaQuery()
                        .eq(Exam::getStatus, "PUBLISHED")
                        .orderByAsc(Exam::getStartTime)
                        .orderByDesc(Exam::getId));
        Map<Long, ExamRecord> records = loadRecords(student.id(), result.getRecords());
        LocalDateTime now = LocalDateTime.now(clock);
        List<StudentExamSummary> views = result.getRecords().stream()
                .map(exam -> {
                    ExamRecord record = autoSubmitIfExpired(records.get(exam.getId()), now);
                    return toSummary(exam, record, now);
                })
                .toList();
        return new PageResult<>(result.getCurrent(), result.getSize(), result.getTotal(), views);
    }

    /**
     * 考试详情。题目内容只在开始考试后通过 exam-record 接口返回。
     */
    @Transactional
    public StudentExamDetail detail(Long examId) {
        LoginUser student = requireStudent();
        Exam exam = examMapper.selectById(examId);
        if (exam == null || "DRAFT".equals(exam.getStatus())) {
            throw new BusinessException(404, "考试不存在");
        }
        ExamRecord record = findRecord(examId, student.id());
        if (!"PUBLISHED".equals(exam.getStatus()) && record == null) {
            throw new BusinessException(404, "考试不存在");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        if (record != null) {
            record = autoSubmitIfExpired(record, now);
        }
        return toDetail(exam, record, now);
    }

    /**
     * 开始考试。同一学生同一考试只有一条 record；重复请求返回同一条未完成记录。
     */
    @Transactional(noRollbackFor = ExamTimeoutSubmittedException.class)
    public StudentExamPaper start(Long examId) {
        LoginUser student = requireStudent();
        Exam exam = examMapper.selectById(examId);
        if (exam == null || !"PUBLISHED".equals(exam.getStatus())) {
            throw new BusinessException(409, "考试未发布或已关闭");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        if (now.isBefore(exam.getStartTime())) {
            throw new BusinessException(409, "考试尚未开始");
        }
        if (!now.isBefore(exam.getEndTime())) {
            throw new BusinessException(409, "考试已结束");
        }
        if (!StringUtils.hasText(exam.getPaperSnapshot())) {
            throw new BusinessException(409, "考试试卷快照缺失，请联系教师");
        }

        ExamRecord existing = findRecord(examId, student.id());
        if (existing != null) {
            ExamRecord locked = getRecordForUpdate(existing.getId(), student.id());
            if (isSubmitted(locked)) {
                throw new BusinessException(409, "本场考试已交卷");
            }
            if (isExpired(locked, now)) {
                gradeAndSubmit(locked, now, true);
                throw new ExamTimeoutSubmittedException(409, "考试已超时，系统已自动交卷");
            }
            List<PaperSnapshotItem> existingSnapshot = parseSnapshot(locked.getPaperSnapshot());
            ensureInProgressStateSafe(locked, existingSnapshot);
            return buildPaper(locked, now);
        }

        List<PaperSnapshotItem> snapshot = parseSnapshot(exam.getPaperSnapshot());
        if (snapshot.isEmpty()) {
            throw new BusinessException(409, "考试试卷没有题目");
        }
        boolean hasManual = snapshot.stream().anyMatch(this::isManualItem);
        ExamRecord record = new ExamRecord();
        record.setExamId(exam.getId());
        record.setStudentId(student.id());
        record.setPaperId(exam.getPaperId());
        record.setPaperSnapshot(exam.getPaperSnapshot());
        record.setStatus(IN_PROGRESS);
        record.setStartTime(now);
        record.setDeadline(calculateDeadline(now, exam));
        record.setObjectiveScore(BigDecimal.ZERO);
        record.setSubjectiveScore(BigDecimal.ZERO);
        record.setTotalScore(BigDecimal.ZERO);
        record.setCorrectCount(0);
        record.setWrongCount(0);
        record.setUnansweredCount(snapshot.size());
        record.setQuestionCount(snapshot.size());
        // 显式初始化阅卷/发布状态，绝不依赖 release_status 数据库默认值 PUBLISHED。
        if (hasManual) {
            record.setGradingStatus(GRADING_PENDING_MANUAL);
            record.setReleaseStatus(RELEASE_NOT_READY);
        } else {
            record.setGradingStatus(GRADING_AUTO_COMPLETED);
            record.setReleaseStatus(RELEASE_PUBLISHED);
        }
        record.setReleasedAt(null);
        record.setReleasedBy(null);
        examRecordMapper.insert(record);

        for (PaperSnapshotItem item : snapshot) {
            answerRecordMapper.insert(newAnswerRecord(record.getId(), item));
        }
        return buildPaper(record, now);
    }

    /**
     * 恢复答题。只允许当前学生读取自己的记录，且记录仍在进行中。
     */
    @Transactional(noRollbackFor = ExamTimeoutSubmittedException.class)
    public StudentExamPaper paper(Long recordId) {
        LoginUser student = requireStudent();
        ExamRecord record = getRecordForUpdate(recordId, student.id());
        if (isSubmitted(record)) {
            throw new BusinessException(409, "本场考试已交卷");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        if (isExpired(record, now)) {
            gradeAndSubmit(record, now, true);
            throw new ExamTimeoutSubmittedException(409, "考试已超时，系统已自动交卷");
        }
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        ensureInProgressStateSafe(record, snapshot);
        return buildPaper(record, now);
    }

    /**
     * 批量保存答案。只接受学生作答字段，不读取客户端分值、阅卷状态或正确答案。
     */
    @Transactional(noRollbackFor = ExamTimeoutSubmittedException.class)
    public StudentAnswerSaveResult saveAnswers(Long recordId, StudentAnswerSaveRequest request) {
        LoginUser student = requireStudent();
        ExamRecord record = getRecordForUpdate(recordId, student.id());
        if (isSubmitted(record)) {
            throw new BusinessException(409, "本场考试已交卷，答案已锁定");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        if (isExpired(record, now)) {
            gradeAndSubmit(record, now, true);
            throw new ExamTimeoutSubmittedException(409, "考试已超时，系统已自动交卷");
        }
        if (request == null || request.answers() == null || request.answers().isEmpty()) {
            throw new BusinessException(400, "答案列表不能为空");
        }

        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        Map<Long, PaperSnapshotItem> questions = snapshotMap(snapshot);
        Set<Long> seenQuestions = new HashSet<>();
        Set<String> seenAttachmentKeys = new HashSet<>();
        List<StudentSavedAnswer> saved = new ArrayList<>();
        for (StudentAnswerSaveRequest.AnswerItem item : request.answers()) {
            if (item == null || item.questionId() == null) {
                throw new BusinessException(400, "题目 ID 不能为空");
            }
            if (!seenQuestions.add(item.questionId())) {
                throw new BusinessException(400, "同一道题不能重复提交答案");
            }
            PaperSnapshotItem question = questions.get(item.questionId());
            if (question == null) {
                throw new BusinessException(400, "题目不属于当前考试");
            }
            AnswerRecord existing = findAnswer(record.getId(), item.questionId());
            saved.add(saveOneAnswer(record, student, question, existing, item, now, seenAttachmentKeys));
        }

        List<AnswerRecord> all = listAnswers(record.getId());
        int answered = (int) all.stream()
                .filter(answer -> {
                    PaperSnapshotItem question = questions.get(answer.getQuestionId());
                    return question != null && isAnswerMeaningful(question, answer);
                })
                .count();
        int total = record.getQuestionCount() == null ? questions.size() : record.getQuestionCount();
        return new StudentAnswerSaveResult(record.getId(), answered, total - answered, saved, now);
    }

    /**
     * 手动交卷。重复调用返回已有成绩，不重复阅卷。
     */
    @Transactional
    public StudentResult submit(Long recordId) {
        LoginUser student = requireStudent();
        ExamRecord record = getRecordForUpdate(recordId, student.id());
        if (isSubmitted(record)) {
            return toResult(record);
        }
        LocalDateTime now = LocalDateTime.now(clock);
        gradeAndSubmit(record, now, now.isAfter(record.getDeadline()));
        return toResult(record);
    }

    /**
     * 成绩查询。未交卷时只允许在超时场景下自动交卷，否则返回 409。
     */
    @Transactional
    public StudentResult result(Long recordId) {
        LoginUser student = requireStudent();
        ExamRecord record = getRecordForUpdate(recordId, student.id());
        if (IN_PROGRESS.equals(record.getStatus())) {
            LocalDateTime now = LocalDateTime.now(clock);
            if (isExpired(record, now)) {
                gradeAndSubmit(record, now, true);
            } else {
                throw new BusinessException(409, "尚未交卷");
            }
        }
        return toResult(record);
    }

    /**
     * 学生历史答题详情。只读，不触发自动交卷，不重新阅卷。
     * 只允许本人已交卷、阅卷完成且成绩已发布的记录。
     */
    @Transactional(readOnly = true)
    public StudentReviewDetail review(Long recordId) {
        LoginUser student = requireStudent();
        ExamRecord record = examRecordMapper.selectOne(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getId, recordId)
                .eq(ExamRecord::getStudentId, student.id())
                .last("LIMIT 1"));
        if (record == null) {
            throw new BusinessException(404, "考试记录不存在");
        }
        if (!isReviewReady(record)) {
            throw new BusinessException(409, "成绩尚未开放");
        }
        StatusInfo statusInfo = statusInfo(record, null);
        if (!statusInfo.published()) {
            throw new BusinessException(409, "成绩尚未开放");
        }

        Exam exam = examMapper.selectById(record.getExamId());
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        Map<Long, AnswerRecord> answerMap = listAnswers(record.getId()).stream()
                .collect(java.util.stream.Collectors.toMap(AnswerRecord::getQuestionId, answer -> answer,
                        (left, right) -> left, LinkedHashMap::new));
        Map<Long, List<StudentAttachmentView>> attachmentViews = loadAttachmentViews(record.getId());
        List<StudentReviewQuestion> questions = new ArrayList<>();
        for (int index = 0; index < snapshot.size(); index++) {
            PaperSnapshotItem item = snapshot.get(index);
            AnswerRecord answer = answerMap.get(item.questionId());
            List<StudentAttachmentView> views = attachmentViews.getOrDefault(item.questionId(), List.of());
            questions.add(buildReviewQuestion(index + 1, item, answer, views));
        }

        BigDecimal paperTotal = snapshot.stream()
                .map(item -> safeScore(item.score()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        String studentName = StringUtils.hasText(student.realName()) ? student.realName() : student.username();
        return new StudentReviewDetail(
                record.getId(),
                record.getExamId(),
                exam == null ? "考试 " + record.getExamId() : exam.getTitle(),
                studentName,
                paperTotal,
                record.getTotalScore(),
                record.getCorrectCount(),
                record.getWrongCount(),
                record.getUnansweredCount(),
                record.getQuestionCount(),
                record.getSubmitTime(),
                "COMPLETED",
                questions,
                record.getSubjectiveScore() == null ? BigDecimal.ZERO : record.getSubjectiveScore(),
                statusInfo.gradingStatus(),
                statusInfo.releaseStatus());
    }

    /**
     * 历史考试。只返回当前学生已提交的记录；未发布成绩由 toResult 脱敏。
     */
    @Transactional
    public PageResult<StudentResult> history(int page, int size) {
        LoginUser student = requireStudent();
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 50);
        LocalDateTime now = LocalDateTime.now(clock);

        List<ExamRecord> inProgress = examRecordMapper.selectList(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getStudentId, student.id())
                .eq(ExamRecord::getStatus, IN_PROGRESS));
        for (ExamRecord record : inProgress) {
            if (isExpired(record, now)) {
                autoSubmitIfExpired(record, now);
            }
        }

        Page<ExamRecord> result = examRecordMapper.selectPage(new Page<>(safePage, safeSize),
                Wrappers.<ExamRecord>lambdaQuery()
                        .eq(ExamRecord::getStudentId, student.id())
                        .in(ExamRecord::getStatus, SUBMITTED, TIMEOUT_SUBMITTED)
                        .orderByDesc(ExamRecord::getSubmitTime)
                        .orderByDesc(ExamRecord::getId));
        List<StudentResult> views = result.getRecords().stream().map(this::toResult).toList();
        return new PageResult<>(result.getCurrent(), result.getSize(), result.getTotal(), views);
    }

    // ---------------------------------------------------------------------
    // 作答保存：七题型分流
    // ---------------------------------------------------------------------

    private StudentSavedAnswer saveOneAnswer(ExamRecord record, LoginUser student, PaperSnapshotItem question,
            AnswerRecord existing, StudentAnswerSaveRequest.AnswerItem item, LocalDateTime now,
            Set<String> seenAttachmentKeys) {
        QuestionType type = QuestionType.fromCodeOrNull(question.type());
        if (type == null) {
            throw new BusinessException(400, "题目类型不支持");
        }
        return switch (type) {
            case SINGLE, MULTIPLE, JUDGE -> saveLegacyObjective(record, question, type, existing, item);
            case FILL -> saveFillAnswer(record, question, existing, item, now);
            case SHORT -> saveShortAnswer(record, question, existing, item, now);
            case MEDIA -> saveMediaAnswer(record, student, question, existing, item, now, seenAttachmentKeys);
            case CODE -> saveCodeAnswer(record, question, existing, item, now);
        };
    }

    private StudentSavedAnswer saveLegacyObjective(ExamRecord record, PaperSnapshotItem question,
            QuestionType type, AnswerRecord existing, StudentAnswerSaveRequest.AnswerItem item) {
        rejectLegacyExtraFields(item);
        String answer = StudentAnswerGrader.normalizeForSave(type.name(), item.answer(), question.options());
        if (!StringUtils.hasText(answer)) {
            removeAnswerRecord(existing, null);
            return new StudentSavedAnswer(item.questionId(), "", false, type.name(), null, null, List.of());
        }
        AnswerRecord answerRecord = existing == null ? newAnswerRecord(record.getId(), question) : existing;
        applyAnswerFields(answerRecord, question, answer, null, null, ANSWER_AUTO_GRADED);
        if (existing == null) {
            answerRecordMapper.insert(answerRecord);
        } else {
            answerRecordMapper.updateById(answerRecord);
        }
        return new StudentSavedAnswer(item.questionId(), answer, true, type.name(), null, null, List.of());
    }

    private StudentSavedAnswer saveFillAnswer(ExamRecord record, PaperSnapshotItem question, AnswerRecord existing,
            StudentAnswerSaveRequest.AnswerItem item, LocalDateTime now) {
        if (StringUtils.hasText(item.answer())) {
            throw new BusinessException(400, "填空题请使用 answerJson.blanks 提交，不能同时提交 answer");
        }
        if (item.answerText() != null && !item.answerText().isEmpty()) {
            throw new BusinessException(400, "填空题不支持 answerText");
        }
        if (item.attachmentKeys() != null && !item.attachmentKeys().isEmpty()) {
            throw new BusinessException(400, "填空题不支持附件");
        }
        FillAnswerConfig config = questionConfigService.requireFill(question);
        Map<Integer, String> submitted = parseFillSubmission(item.answerJson(), config);
        ObjectNode canonical = objectMapper.createObjectNode();
        ArrayNode blanks = canonical.putArray("blanks");
        boolean any = false;
        for (FillAnswerConfig.Blank blank : config.blanks()) {
            String value = submitted.getOrDefault(blank.no(), "");
            if (!isBlankText(value)) {
                any = true;
            }
            ObjectNode blankNode = blanks.addObject();
            blankNode.put("no", blank.no());
            blankNode.put("value", value);
        }
        if (!any) {
            removeAnswerRecord(existing, now);
            return new StudentSavedAnswer(item.questionId(), "", false, "FILL", null, null, List.of());
        }
        AnswerRecord answerRecord = existing == null ? newAnswerRecord(record.getId(), question) : existing;
        applyAnswerFields(answerRecord, question, "", null, canonical, ANSWER_AUTO_GRADED);
        if (existing == null) {
            answerRecordMapper.insert(answerRecord);
        } else {
            answerRecordMapper.updateById(answerRecord);
        }
        return new StudentSavedAnswer(item.questionId(), "", true, "FILL", null, canonical, List.of());
    }

    private StudentSavedAnswer saveShortAnswer(ExamRecord record, PaperSnapshotItem question, AnswerRecord existing,
            StudentAnswerSaveRequest.AnswerItem item, LocalDateTime now) {
        if (StringUtils.hasText(item.answer())) {
            throw new BusinessException(400, "简答题请使用 answerText 提交，不能同时提交 answer");
        }
        if (item.answerJson() != null) {
            throw new BusinessException(400, "简答题不支持 answerJson");
        }
        if (item.attachmentKeys() != null && !item.attachmentKeys().isEmpty()) {
            throw new BusinessException(400, "简答题不支持附件");
        }
        ShortAnswerConfig config = questionConfigService.requireShort(question);
        String text = stripEdges(item.answerText());
        if (text.isEmpty()) {
            removeAnswerRecord(existing, now);
            return new StudentSavedAnswer(item.questionId(), "", false, "SHORT", null, null, List.of());
        }
        if (text.length() > SHORT_MAX_LENGTH) {
            throw new BusinessException(400, "简答题答案不能超过 5000 个字符");
        }
        if (config.maxWords() > 0 && text.length() > config.maxWords()) {
            throw new BusinessException(400, "简答题答案不能超过 " + config.maxWords() + " 个字符");
        }
        if (config.minWords() > 0 && text.length() < config.minWords()) {
            throw new BusinessException(400, "简答题答案不能少于 " + config.minWords() + " 个字符");
        }
        AnswerRecord answerRecord = existing == null ? newAnswerRecord(record.getId(), question) : existing;
        applyAnswerFields(answerRecord, question, "", text, null, ANSWER_PENDING_MANUAL);
        if (existing == null) {
            answerRecordMapper.insert(answerRecord);
        } else {
            answerRecordMapper.updateById(answerRecord);
        }
        return new StudentSavedAnswer(item.questionId(), "", true, "SHORT", text, null, List.of());
    }

    private StudentSavedAnswer saveCodeAnswer(ExamRecord record, PaperSnapshotItem question, AnswerRecord existing,
            StudentAnswerSaveRequest.AnswerItem item, LocalDateTime now) {
        if (StringUtils.hasText(item.answer())) {
            throw new BusinessException(400, "编程题请使用 answerText 提交，不能同时提交 answer");
        }
        if (item.attachmentKeys() != null && !item.attachmentKeys().isEmpty()) {
            throw new BusinessException(400, "编程题不支持附件");
        }
        CodeAnswerConfig config = questionConfigService.requireCode(question);
        String language = parseCodeLanguage(item.answerJson());
        if (language != null && config.languages().stream().noneMatch(value -> value.name().equals(language))) {
            throw new BusinessException(400, "所选编程语言不在本题允许范围内");
        }
        String code = stripEdges(item.answerText());
        if (code.isEmpty()) {
            removeAnswerRecord(existing, now);
            return new StudentSavedAnswer(item.questionId(), "", false, "CODE", null, null, List.of());
        }
        if (language == null) {
            throw new BusinessException(400, "编程题必须选择编程语言");
        }
        if (code.length() > CODE_MAX_LENGTH) {
            throw new BusinessException(400, "代码不能超过 20000 个字符");
        }
        ObjectNode json = objectMapper.createObjectNode();
        json.put("language", language);
        AnswerRecord answerRecord = existing == null ? newAnswerRecord(record.getId(), question) : existing;
        applyAnswerFields(answerRecord, question, "", code, json, ANSWER_PENDING_MANUAL);
        if (existing == null) {
            answerRecordMapper.insert(answerRecord);
        } else {
            answerRecordMapper.updateById(answerRecord);
        }
        return new StudentSavedAnswer(item.questionId(), "", true, "CODE", code, json, List.of());
    }

    private StudentSavedAnswer saveMediaAnswer(ExamRecord record, LoginUser student, PaperSnapshotItem question,
            AnswerRecord existing, StudentAnswerSaveRequest.AnswerItem item, LocalDateTime now,
            Set<String> seenAttachmentKeys) {
        if (StringUtils.hasText(item.answer())) {
            throw new BusinessException(400, "多媒体题请使用 answerText 与 attachmentKeys 提交，不能同时提交 answer");
        }
        if (item.answerJson() != null) {
            throw new BusinessException(400, "多媒体题请使用 attachmentKeys 提交附件，不支持 answerJson");
        }
        MediaAnswerConfig config = questionConfigService.requireMedia(question);
        String text = stripEdges(item.answerText());
        if (text.length() > config.maxTextLength()) {
            throw new BusinessException(400, "多媒体题文字说明不能超过 " + config.maxTextLength() + " 个字符");
        }
        List<String> keys = item.attachmentKeys() == null ? List.of() : item.attachmentKeys();
        if (keys.isEmpty()) {
            if (!text.isEmpty()) {
                throw new BusinessException(400, "多媒体作答题至少需要上传 1 个附件");
            }
            removeAnswerRecord(existing, now);
            return new StudentSavedAnswer(item.questionId(), "", false, "MEDIA", null, null, List.of());
        }
        if (config.textRequired() && text.isEmpty()) {
            throw new BusinessException(400, "多媒体题必须填写文字说明");
        }
        int maxCount = Math.min(Math.max(config.maxCount(), 1), MEDIA_MAX_COUNT_HARD_LIMIT);
        if (keys.size() > maxCount) {
            throw new BusinessException(400, "附件数量不能超过 " + maxCount + " 个");
        }
        if (keys.size() > 10) {
            throw new BusinessException(400, "附件数量不能超过 10 个");
        }

        Set<String> normalizedKeys = new HashSet<>();
        for (String key : keys) {
            if (!StringUtils.hasText(key)) {
                throw new BusinessException(400, "非法文件标识");
            }
            if (!normalizedKeys.add(key)) {
                throw new BusinessException(400, "附件标识不能重复");
            }
            if (!seenAttachmentKeys.add(key)) {
                throw new BusinessException(400, "同一附件不能重复提交或绑定到多道题");
            }
        }

        Map<String, FileStorageService.AttachmentFile> existingByKey = new HashMap<>();
        if (existing != null) {
            for (FileStorageService.AttachmentFile bound : fileStorageService.listAttachmentsForAnswer(existing.getId())) {
                if (bound.attachment() != null && bound.file() != null && bound.file().getFileKey() != null) {
                    existingByKey.put(bound.file().getFileKey(), bound);
                }
            }
        }

        List<FileObject> desiredFiles = new ArrayList<>();
        long totalBytes = 0L;
        for (String key : keys) {
            FileStorageService.AttachmentFile bound = existingByKey.get(key);
            FileObject file;
            if (bound != null) {
                verifyExistingAttachment(existing, bound, student.id(), record.getId(), question.questionId());
                file = bound.file();
            } else {
                file = fileStorageService.lockOwnedTempFileForBinding(key, student.id());
            }
            validateMediaFile(file, config);
            long sizeBytes = file.getSizeBytes() == null ? 0L : file.getSizeBytes();
            totalBytes += sizeBytes;
            if (totalBytes > MEDIA_QUESTION_MAX_BYTES) {
                throw new BusinessException(400, "本题附件总大小不能超过 60MB");
            }
            desiredFiles.add(file);
        }
        Long excludeAnswerId = existing == null ? -1L : existing.getId();
        long otherBytes = fileStorageService.sumBoundBytesForExamRecordExcludingAnswer(record.getId(), excludeAnswerId);
        if (otherBytes + totalBytes > MEDIA_EXAM_RECORD_MAX_BYTES) {
            throw new BusinessException(400, "本场考试附件总大小不能超过 200MB");
        }

        ObjectNode json = objectMapper.createObjectNode();
        ArrayNode keyArray = json.putArray("attachmentKeys");
        for (String key : keys) {
            keyArray.add(key);
        }
        String storedText = text.isEmpty() ? null : text;
        AnswerRecord answerRecord = existing == null ? newAnswerRecord(record.getId(), question) : existing;
        applyAnswerFields(answerRecord, question, "", storedText, json, ANSWER_PENDING_MANUAL);
        if (existing == null) {
            answerRecordMapper.insert(answerRecord);
            fileStorageService.syncAnswerAttachments(answerRecord.getId(), record.getId(), question.questionId(),
                    desiredFiles, now);
        } else {
            fileStorageService.syncAnswerAttachments(answerRecord.getId(), record.getId(), question.questionId(),
                    desiredFiles, now);
            answerRecordMapper.updateById(answerRecord);
        }
        return new StudentSavedAnswer(item.questionId(), "", true, "MEDIA", storedText, json, List.copyOf(keys));
    }

    private void verifyExistingAttachment(AnswerRecord answerRecord, FileStorageService.AttachmentFile bound,
            Long studentId, Long recordId, Long questionId) {
        FileObject file = bound.file();
        AnswerAttachment attachment = bound.attachment();
        if (file == null || attachment == null
                || !studentId.equals(file.getUploaderId())
                || !recordId.equals(file.getBoundRecordId())
                || !questionId.equals(file.getBoundQuestionId())
                || !FileStorageService.STATUS_BOUND.equals(file.getStatus())
                || !recordId.equals(attachment.getExamRecordId())
                || !questionId.equals(attachment.getQuestionId())
                || (answerRecord == null || answerRecord.getId() == null
                        || !answerRecord.getId().equals(attachment.getAnswerRecordId()))) {
            throw new BusinessException(409, "附件绑定状态异常，请重新上传");
        }
    }

    private void validateMediaFile(FileObject file, MediaAnswerConfig config) {
        MediaAnswerConfig.MediaKind kind;
        try {
            kind = MediaAnswerConfig.MediaKind.valueOf(file.getFileKind() == null
                    ? "" : file.getFileKind().trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(400, "附件类型不符合题目要求");
        }
        if (config.allowedKinds() == null || !config.allowedKinds().contains(kind)) {
            throw new BusinessException(400, "附件类型不符合题目要求");
        }
        long sizeBytes = file.getSizeBytes() == null ? 0L : file.getSizeBytes();
        long configuredLimit = (long) config.maxFileSizeMb() * 1024L * 1024L;
        long globalLimit = kind.getGlobalMaxFileSizeMb() * 1024L * 1024L;
        if (sizeBytes < 0 || sizeBytes > configuredLimit || sizeBytes > globalLimit) {
            throw new BusinessException(400, "附件大小超过题目允许上限");
        }
    }

    private Map<Integer, String> parseFillSubmission(JsonNode answerJson, FillAnswerConfig config) {
        Map<Integer, String> values = new HashMap<>();
        if (answerJson == null || answerJson.isNull()) {
            return values;
        }
        if (!answerJson.isObject()) {
            throw new BusinessException(400, "填空题答案格式错误");
        }
        rejectUnknownJsonFields(answerJson, Set.of("blanks"), "填空题作答包含不支持的字段：");
        JsonNode blanks = answerJson.get("blanks");
        if (blanks == null || blanks.isNull()) {
            return values;
        }
        if (!blanks.isArray()) {
            throw new BusinessException(400, "填空题答案格式错误");
        }
        int blankCount = config.blanks().size();
        for (JsonNode node : blanks) {
            if (node == null || !node.isObject()) {
                throw new BusinessException(400, "填空题答案格式错误");
            }
            rejectUnknownJsonFields(node, Set.of("no", "value"), "填空题空答案包含不支持的字段：");
            JsonNode noNode = node.get("no");
            if (noNode == null || !noNode.isIntegralNumber()) {
                throw new BusinessException(400, "填空题空号必须是整数");
            }
            int no = noNode.asInt();
            if (no < 1 || no > blankCount) {
                throw new BusinessException(400, "填空题空号不属于当前题目");
            }
            if (values.containsKey(no)) {
                throw new BusinessException(400, "填空题空号不能重复提交");
            }
            JsonNode valueNode = node.get("value");
            String value;
            if (valueNode == null || valueNode.isNull()) {
                value = "";
            } else if (valueNode.isTextual()) {
                value = valueNode.asText();
            } else {
                throw new BusinessException(400, "第 " + no + " 空答案必须是字符串");
            }
            if (value.length() > FILL_BLANK_VALUE_MAX_LENGTH) {
                throw new BusinessException(400, "第 " + no + " 空答案不能超过 200 个字符");
            }
            values.put(no, value);
        }
        return values;
    }

    private String parseCodeLanguage(JsonNode answerJson) {
        if (answerJson == null || answerJson.isNull()) {
            return null;
        }
        if (!answerJson.isObject()) {
            throw new BusinessException(400, "编程题作答格式错误");
        }
        rejectUnknownJsonFields(answerJson, Set.of("language"), "编程题作答包含不支持的字段：");
        JsonNode languageNode = answerJson.get("language");
        if (languageNode == null || languageNode.isNull()) {
            return null;
        }
        if (!languageNode.isTextual() || !StringUtils.hasText(languageNode.asText())) {
            throw new BusinessException(400, "编程题语言格式错误");
        }
        String normalized = languageNode.asText().trim().toUpperCase(Locale.ROOT);
        try {
            return CodeAnswerConfig.CodeLanguage.valueOf(normalized).name();
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(400, "不支持的编程语言");
        }
    }

    private void rejectLegacyExtraFields(StudentAnswerSaveRequest.AnswerItem item) {
        if (item.answerText() != null || item.answerJson() != null
                || (item.attachmentKeys() != null && !item.attachmentKeys().isEmpty())) {
            throw new BusinessException(400, "客观选择题仅支持 answer 字段");
        }
    }

    private void rejectUnknownJsonFields(JsonNode node, Set<String> allowed, String messagePrefix) {
        Iterator<String> fieldNames = node.fieldNames();
        while (fieldNames.hasNext()) {
            String name = fieldNames.next();
            if (!allowed.contains(name)) {
                throw new BusinessException(400, messagePrefix + name);
            }
        }
    }

    private void applyAnswerFields(AnswerRecord answer, PaperSnapshotItem question, String legacyAnswer,
            String answerText, JsonNode answerJson, String gradingStatus) {
        answer.setQuestionType(question.type());
        answer.setAnswer(legacyAnswer == null ? "" : legacyAnswer);
        answer.setAnswerText(answerText);
        answer.setAnswerJson(answerJson == null ? null : toJsonString(answerJson));
        answer.setIsCorrect(0);
        answer.setScore(BigDecimal.ZERO);
        answer.setQuestionScore(safeScore(question.score()));
        answer.setGradingStatus(gradingStatus);
    }

    private void removeAnswerRecord(AnswerRecord existing, LocalDateTime now) {
        if (existing == null) {
            return;
        }
        fileStorageService.clearAnswerAttachments(existing.getId(), now);
        answerRecordMapper.deleteById(existing.getId());
    }

    // ---------------------------------------------------------------------
    // 交卷与自动阅卷
    // ---------------------------------------------------------------------

    private ExamRecord autoSubmitIfExpired(ExamRecord record, LocalDateTime now) {
        if (record == null || !IN_PROGRESS.equals(record.getStatus()) || !isExpired(record, now)) {
            return record;
        }
        ExamRecord locked = getRecordForUpdate(record.getId(), record.getStudentId());
        if (IN_PROGRESS.equals(locked.getStatus()) && isExpired(locked, now)) {
            gradeAndSubmit(locked, now, true);
        }
        return locked;
    }

    private void gradeAndSubmit(ExamRecord record, LocalDateTime now, boolean timeout) {
        // 数据库 submit_time 是 DATETIME(0)，响应也按秒序列化。
        // 在写入前统一截断，避免首次响应与 MySQL 四舍五入后的重复提交响应差 1 秒。
        now = now.truncatedTo(ChronoUnit.SECONDS);
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        Map<Long, AnswerRecord> answerMap = listAnswers(record.getId()).stream()
                .collect(java.util.stream.Collectors.toMap(AnswerRecord::getQuestionId, answer -> answer,
                        (left, right) -> left, LinkedHashMap::new));
        int correct = 0;
        int wrong = 0;
        int unanswered = 0;
        BigDecimal objective = BigDecimal.ZERO;
        BigDecimal subjective = BigDecimal.ZERO;

        for (PaperSnapshotItem item : snapshot) {
            AnswerRecord answer = answerMap.get(item.questionId());
            boolean manual = isManualItem(item);
            boolean answered;
            boolean isCorrect = false;
            BigDecimal score = BigDecimal.ZERO;
            String answerGradingStatus;
            if (manual) {
                answered = isAnswerMeaningful(item, answer);
                answerGradingStatus = ANSWER_PENDING_MANUAL;
                if (answered) {
                    wrong++;
                } else {
                    unanswered++;
                }
            } else if (QuestionType.fromCodeOrNull(item.type()) == QuestionType.FILL) {
                FillAnswerConfig config = questionConfigService.requireFill(item);
                JsonNode studentJson = parseAnswerJsonSafe(answer == null ? null : answer.getAnswerJson());
                FillAnswerGrader.GradeResult grade = FillAnswerGrader.grade(config, studentJson, item.score());
                answered = grade.answered();
                isCorrect = grade.fullyCorrect();
                score = grade.score();
                answerGradingStatus = ANSWER_AUTO_GRADED;
                objective = objective.add(score);
                if (isCorrect) {
                    correct++;
                } else if (answered) {
                    wrong++;
                } else {
                    unanswered++;
                }
            } else {
                String raw = answer == null ? null : answer.getAnswer();
                answered = StringUtils.hasText(raw);
                isCorrect = answered && StudentAnswerGrader.isCorrect(item.type(), raw, item.answer());
                score = isCorrect ? safeScore(item.score()) : BigDecimal.ZERO;
                answerGradingStatus = ANSWER_AUTO_GRADED;
                objective = objective.add(score);
                if (isCorrect) {
                    correct++;
                } else if (answered) {
                    wrong++;
                } else {
                    unanswered++;
                }
            }

            if (answer == null) {
                answer = newAnswerRecord(record.getId(), item);
                answer.setAnswer("");
                answerRecordMapper.insert(answer);
            }
            answer.setQuestionType(item.type());
            answer.setQuestionScore(safeScore(item.score()));
            answer.setIsCorrect(isCorrect ? 1 : 0);
            answer.setScore(score);
            answer.setGradingStatus(answerGradingStatus);
            answerRecordMapper.updateById(answer);
        }

        boolean hasManual = snapshot.stream().anyMatch(this::isManualItem);
        record.setStatus(timeout ? TIMEOUT_SUBMITTED : SUBMITTED);
        record.setSubmitTime(now);
        record.setObjectiveScore(objective);
        record.setSubjectiveScore(subjective);
        record.setTotalScore(objective.add(subjective));
        record.setCorrectCount(correct);
        record.setWrongCount(wrong);
        record.setUnansweredCount(unanswered);
        record.setQuestionCount(snapshot.size());
        if (hasManual) {
            // 本阶段没有人工打分入口：人工题全部保持待阅卷，整份成绩不可发布。
            record.setGradingStatus(GRADING_PENDING_MANUAL);
            record.setReleaseStatus(RELEASE_NOT_READY);
            record.setReleasedAt(null);
            record.setReleasedBy(null);
        } else {
            record.setGradingStatus(GRADING_AUTO_COMPLETED);
            record.setReleaseStatus(RELEASE_PUBLISHED);
            record.setReleasedAt(now);
            record.setReleasedBy(null);
        }
        examRecordMapper.updateById(record);
    }

    // ---------------------------------------------------------------------
    // 学生端 DTO 装配（安全白名单）
    // ---------------------------------------------------------------------

    private StudentExamPaper buildPaper(ExamRecord record, LocalDateTime now) {
        Exam exam = examMapper.selectById(record.getExamId());
        Paper paper = exam == null ? null : paperMapper.selectById(exam.getPaperId());
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        Map<Long, AnswerRecord> answers = listAnswers(record.getId()).stream()
                .collect(java.util.stream.Collectors.toMap(AnswerRecord::getQuestionId, answer -> answer,
                        (left, right) -> left, LinkedHashMap::new));
        Map<Long, List<StudentAttachmentView>> attachmentViews = loadAttachmentViews(record.getId());
        List<StudentPaperQuestion> questions = snapshot.stream()
                .map(item -> {
                    AnswerRecord answer = answers.get(item.questionId());
                    boolean manual = isManualItem(item);
                    String selected = answer == null || answer.getAnswer() == null ? "" : answer.getAnswer();
                    String answerText = answer == null ? null : answer.getAnswerText();
                    JsonNode answerJson = answer == null ? null : parseAnswerJsonSafe(answer.getAnswerJson());
                    List<StudentAttachmentView> views = attachmentViews.getOrDefault(item.questionId(), List.of());
                    boolean answered = isAnswerMeaningful(item, answer) || (manual && !views.isEmpty());
                    String gradingStatus = answer != null && StringUtils.hasText(answer.getGradingStatus())
                            ? answer.getGradingStatus()
                            : (manual ? ANSWER_PENDING_MANUAL : ANSWER_AUTO_GRADED);
                    return new StudentPaperQuestion(
                            item.questionId(),
                            item.type(),
                            item.content(),
                            item.options() == null ? List.of() : item.options(),
                            safeScore(item.score()),
                            item.sortOrder(),
                            selected,
                            answered,
                            manual ? "MANUAL" : "AUTO",
                            questionConfigService.projectSafeConfig(item),
                            answerText,
                            answerJson,
                            views,
                            gradingStatus);
                })
                .toList();
        int answered = (int) questions.stream().filter(StudentPaperQuestion::answered).count();
        BigDecimal total = paper != null && paper.getTotalScore() != null
                ? paper.getTotalScore()
                : snapshot.stream().map(item -> safeScore(item.score())).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new StudentExamPaper(
                record.getId(),
                record.getExamId(),
                exam == null ? "考试" : exam.getTitle(),
                paper == null ? "试卷" : paper.getTitle(),
                record.getStartTime(),
                record.getDeadline(),
                now,
                remainingSeconds(record, now),
                snapshot.size(),
                answered,
                snapshot.size() - answered,
                total,
                record.getStatus(),
                questions);
    }

    private StudentExamSummary toSummary(Exam exam, ExamRecord record, LocalDateTime now) {
        Paper paper = paperMapper.selectById(exam.getPaperId());
        Subject subject = subjectMapper.selectById(exam.getSubjectId());
        String gradingStatus = null;
        String releaseStatus = null;
        if (record != null && isSubmitted(record)) {
            StatusInfo statusInfo = statusInfo(record, exam);
            gradingStatus = statusInfo.gradingStatus();
            releaseStatus = statusInfo.releaseStatus();
        }
        return new StudentExamSummary(
                exam.getId(),
                exam.getTitle(),
                paper == null ? null : paper.getTitle(),
                subject == null ? null : subject.getName(),
                exam.getStartTime(),
                exam.getEndTime(),
                exam.getDurationMinutes(),
                paper == null ? BigDecimal.ZERO : paper.getTotalScore(),
                paper == null ? 0 : paper.getQuestionCount(),
                exam.getStatus(),
                resolveState(exam, record, now),
                record == null ? null : record.getId(),
                record == null ? null : record.getStatus(),
                record == null ? null : record.getDeadline(),
                remainingSeconds(record, now),
                gradingStatus,
                releaseStatus);
    }

    private StudentExamDetail toDetail(Exam exam, ExamRecord record, LocalDateTime now) {
        Paper paper = paperMapper.selectById(exam.getPaperId());
        Subject subject = subjectMapper.selectById(exam.getSubjectId());
        return new StudentExamDetail(
                exam.getId(),
                exam.getTitle(),
                exam.getDescription(),
                paper == null ? null : paper.getTitle(),
                subject == null ? null : subject.getName(),
                exam.getStartTime(),
                exam.getEndTime(),
                exam.getDurationMinutes(),
                paper == null ? BigDecimal.ZERO : paper.getTotalScore(),
                paper == null ? 0 : paper.getQuestionCount(),
                exam.getStatus(),
                resolveState(exam, record, now),
                record == null ? null : record.getId(),
                record == null ? null : record.getStatus(),
                record == null ? null : record.getDeadline(),
                remainingSeconds(record, now),
                now);
    }

    private StudentResult toResult(ExamRecord record) {
        Exam exam = examMapper.selectById(record.getExamId());
        StatusInfo info = statusInfo(record, exam);
        boolean published = info.published();
        return new StudentResult(
                record.getId(),
                record.getExamId(),
                exam == null ? "考试 " + record.getExamId() : exam.getTitle(),
                record.getStatus(),
                record.getStartTime(),
                record.getDeadline(),
                record.getSubmitTime(),
                published ? (record.getObjectiveScore() == null ? BigDecimal.ZERO : record.getObjectiveScore()) : null,
                published ? (record.getTotalScore() == null ? BigDecimal.ZERO : record.getTotalScore()) : null,
                published ? (record.getCorrectCount() == null ? 0 : record.getCorrectCount()) : null,
                published ? (record.getWrongCount() == null ? 0 : record.getWrongCount()) : null,
                published ? (record.getUnansweredCount() == null ? 0 : record.getUnansweredCount()) : null,
                record.getQuestionCount() == null ? 0 : record.getQuestionCount(),
                info.gradingStatus(),
                info.releaseStatus(),
                published ? (record.getSubjectiveScore() == null ? BigDecimal.ZERO : record.getSubjectiveScore()) : null,
                info.hasManualQuestions());
    }

    private StudentReviewQuestion buildReviewQuestion(int questionNo, PaperSnapshotItem item,
            AnswerRecord answer, List<StudentAttachmentView> views) {
        QuestionType type = QuestionType.fromCodeOrNull(item.type());
        boolean manual = isManualItem(item);
        boolean answered = answer != null && (isAnswerMeaningful(item, answer) || (manual && !views.isEmpty()));
        Boolean isCorrect = answered ? Boolean.valueOf(answer != null && Integer.valueOf(1).equals(answer.getIsCorrect())) : null;
        BigDecimal earnedScore = answer == null || answer.getScore() == null ? BigDecimal.ZERO : answer.getScore();
        String answerStatus = !answered ? "UNANSWERED" : (Boolean.TRUE.equals(isCorrect) ? "CORRECT" : "WRONG");
        JsonNode studentJson = answer == null ? null : parseAnswerJsonSafe(answer.getAnswerJson());
        String studentAnswer = reviewStudentAnswer(item, answer, type);
        String correctAnswer = reviewCorrectAnswer(item, type);
        List<StudentFillBlankResult> blankResults = null;
        if (type == QuestionType.FILL) {
            blankResults = buildBlankResults(item, studentJson);
        }
        String gradingStatus = answer != null && StringUtils.hasText(answer.getGradingStatus())
                ? answer.getGradingStatus()
                : (manual ? ANSWER_PENDING_MANUAL : ANSWER_AUTO_GRADED);
        return new StudentReviewQuestion(
                item.questionId(),
                questionNo,
                item.type(),
                item.content(),
                item.options() == null ? List.of() : item.options(),
                studentAnswer,
                correctAnswer,
                isCorrect,
                earnedScore,
                safeScore(item.score()),
                item.analysis() == null ? "" : item.analysis(),
                answerStatus,
                manual ? "MANUAL" : "AUTO",
                answer == null ? null : answer.getAnswerText(),
                studentJson,
                views,
                blankResults,
                gradingStatus,
                answer == null ? null : answer.getGraderComment(),
                answer == null ? null : answer.getGradedAt());
    }

    private String reviewStudentAnswer(PaperSnapshotItem item, AnswerRecord answer, QuestionType type) {
        if (answer == null) {
            return "";
        }
        if (type == QuestionType.FILL) {
            return formatFillStudentAnswer(answer.getAnswerJson());
        }
        if (type == null || type.isLegacyObjective()) {
            return answer.getAnswer() == null ? "" : answer.getAnswer();
        }
        return answer.getAnswerText() == null ? "" : answer.getAnswerText();
    }

    private String reviewCorrectAnswer(PaperSnapshotItem item, QuestionType type) {
        if (type == null || type.isLegacyObjective()) {
            return item.answer() == null ? "" : item.answer();
        }
        try {
            return switch (type) {
                case FILL -> formatFillCorrectAnswer(questionConfigService.requireFill(item));
                case SHORT -> {
                    ShortAnswerConfig config = questionConfigService.requireShort(item);
                    yield StringUtils.hasText(config.referenceAnswer()) ? config.referenceAnswer() : safeText(item.answer());
                }
                case CODE -> {
                    CodeAnswerConfig config = questionConfigService.requireCode(item);
                    yield StringUtils.hasText(config.referenceAnswer()) ? config.referenceAnswer() : safeText(item.answer());
                }
                case MEDIA -> {
                    MediaAnswerConfig config = questionConfigService.requireMedia(item);
                    yield StringUtils.hasText(config.referenceAnswer()) ? config.referenceAnswer() : safeText(item.answer());
                }
                default -> safeText(item.answer());
            };
        } catch (RuntimeException exception) {
            return safeText(item.answer());
        }
    }

    private String formatFillStudentAnswer(String answerJson) {
        JsonNode node = parseAnswerJsonSafe(answerJson);
        if (node == null || !node.isObject() || !node.has("blanks") || !node.get("blanks").isArray()) {
            return "";
        }
        List<String> parts = new ArrayList<>();
        for (JsonNode blank : node.get("blanks")) {
            if (blank == null || !blank.isObject() || !blank.hasNonNull("no")) {
                continue;
            }
            String value = blank.hasNonNull("value") ? blank.get("value").asText("") : "";
            parts.add("空" + blank.get("no").asInt() + "：" + value);
        }
        return String.join("；", parts);
    }

    private String formatFillCorrectAnswer(FillAnswerConfig config) {
        List<String> parts = new ArrayList<>();
        for (FillAnswerConfig.Blank blank : config.blanks()) {
            parts.add("空" + blank.no() + "：" + String.join(" / ", blank.acceptAnswers()));
        }
        return String.join("；", parts);
    }

    private List<StudentFillBlankResult> buildBlankResults(PaperSnapshotItem item, JsonNode studentJson) {
        try {
            FillAnswerConfig config = questionConfigService.requireFill(item);
            FillAnswerGrader.GradeResult result = FillAnswerGrader.grade(config, studentJson, item.score());
            List<StudentFillBlankResult> blanks = new ArrayList<>();
            for (FillAnswerGrader.BlankGrade blank : result.blankResults()) {
                blanks.add(new StudentFillBlankResult(blank.no(), blank.studentValue(), blank.correct(),
                        blank.acceptedAnswers()));
            }
            return blanks;
        } catch (RuntimeException exception) {
            return null;
        }
    }

    // ---------------------------------------------------------------------
    // 状态与兼容辅助
    // ---------------------------------------------------------------------

    private record StatusInfo(boolean hasManualQuestions, String gradingStatus, String releaseStatus, boolean published) {
    }

    private StatusInfo statusInfo(ExamRecord record, Exam exam) {
        boolean hasManual = hasManualQuestions(record, exam);
        boolean storedRelease = StringUtils.hasText(record.getReleaseStatus());
        String release = storedRelease ? record.getReleaseStatus().trim().toUpperCase(Locale.ROOT)
                : (hasManual ? RELEASE_NOT_READY : RELEASE_PUBLISHED);
        String grading = StringUtils.hasText(record.getGradingStatus())
                ? record.getGradingStatus().trim().toUpperCase(Locale.ROOT)
                : (hasManual ? GRADING_PENDING_MANUAL : GRADING_AUTO_COMPLETED);
        boolean published;
        if (storedRelease) {
            // 发布门禁双保险：含人工题的记录只有阅卷状态 COMPLETED 才允许学生看到成绩/答案详情。
            published = RELEASE_PUBLISHED.equals(release) && (!hasManual || GRADING_COMPLETED.equals(grading));
        } else {
            // 旧 V1.0 记录没有 release_status 字段时按题面兼容为已发布；含人工题的新快照不允许走此兜底。
            published = !hasManual;
        }
        return new StatusInfo(hasManual, grading, release, published);
    }

    private boolean hasManualQuestions(ExamRecord record, Exam exam) {
        try {
            return parseSnapshot(record.getPaperSnapshot()).stream().anyMatch(this::isManualItem);
        } catch (RuntimeException exception) {
            if (exam != null && exam.getManualQuestionCount() != null) {
                return exam.getManualQuestionCount() > 0;
            }
            return false;
        }
    }

    /**
     * 以题型领域定义为准判定人工阅卷题：FILL 永远自动判分，SHORT/MEDIA/CODE 永远人工阅卷。
     * 旧快照缺少 gradingMode 时由题型自动推导，不改变旧三题型行为。
     */
    private boolean isManualItem(PaperSnapshotItem item) {
        QuestionType type = QuestionType.fromCodeOrNull(item.type());
        if (type == null) {
            return item.isManualGrading();
        }
        if (type.isLegacyObjective() || type == QuestionType.FILL) {
            return false;
        }
        return true;
    }

    private void ensureInProgressStateSafe(ExamRecord record, List<PaperSnapshotItem> snapshot) {
        if (record == null || !IN_PROGRESS.equals(record.getStatus())) {
            return;
        }
        boolean hasManual = snapshot.stream().anyMatch(this::isManualItem);
        String expectedGrading = hasManual ? GRADING_PENDING_MANUAL : GRADING_AUTO_COMPLETED;
        String expectedRelease = hasManual ? RELEASE_NOT_READY : RELEASE_PUBLISHED;
        boolean changed = false;
        if (!expectedGrading.equals(record.getGradingStatus())) {
            record.setGradingStatus(expectedGrading);
            changed = true;
        }
        if (!expectedRelease.equals(record.getReleaseStatus())) {
            record.setReleaseStatus(expectedRelease);
            changed = true;
        }
        if (record.getSubjectiveScore() == null) {
            record.setSubjectiveScore(BigDecimal.ZERO);
            changed = true;
        }
        if (changed) {
            examRecordMapper.updateById(record);
        }
    }

    private boolean isAnswerMeaningful(PaperSnapshotItem item, AnswerRecord answer) {
        if (answer == null) {
            return false;
        }
        QuestionType type = QuestionType.fromCodeOrNull(item.type());
        if (type == null) {
            return StringUtils.hasText(answer.getAnswer());
        }
        return switch (type) {
            case SINGLE, MULTIPLE, JUDGE -> StringUtils.hasText(answer.getAnswer());
            case FILL -> hasMeaningfulFillAnswer(answer.getAnswerJson());
            case SHORT, CODE -> StringUtils.hasText(answer.getAnswerText());
            case MEDIA -> StringUtils.hasText(answer.getAnswerText())
                    || !extractAttachmentKeys(answer.getAnswerJson()).isEmpty();
        };
    }

    private boolean hasMeaningfulFillAnswer(String answerJson) {
        JsonNode node = parseAnswerJsonSafe(answerJson);
        if (node == null || !node.isObject() || !node.has("blanks") || !node.get("blanks").isArray()) {
            return false;
        }
        for (JsonNode blank : node.get("blanks")) {
            if (blank != null && blank.isObject() && blank.hasNonNull("value")
                    && blank.get("value").isTextual() && !isBlankText(blank.get("value").asText())) {
                return true;
            }
        }
        return false;
    }

    private List<String> extractAttachmentKeys(String answerJson) {
        JsonNode node = parseAnswerJsonSafe(answerJson);
        if (node == null || !node.isObject() || !node.has("attachmentKeys") || !node.get("attachmentKeys").isArray()) {
            return List.of();
        }
        List<String> keys = new ArrayList<>();
        for (JsonNode keyNode : node.get("attachmentKeys")) {
            if (keyNode != null && keyNode.isTextual() && StringUtils.hasText(keyNode.asText())) {
                keys.add(keyNode.asText());
            }
        }
        return keys;
    }

    private Map<Long, List<StudentAttachmentView>> loadAttachmentViews(Long examRecordId) {
        Map<Long, List<StudentAttachmentView>> grouped = new LinkedHashMap<>();
        for (FileStorageService.AttachmentFile item : fileStorageService.listAttachmentsForExamRecord(examRecordId)) {
            if (item == null || item.attachment() == null || item.file() == null) {
                continue;
            }
            FileObject file = item.file();
            if (!FileStorageService.STATUS_BOUND.equals(file.getStatus())) {
                continue;
            }
            StudentAttachmentView view = new StudentAttachmentView(
                    file.getFileKey(),
                    file.getFileKind(),
                    file.getOriginalName(),
                    file.getContentType(),
                    file.getSizeBytes());
            grouped.computeIfAbsent(item.attachment().getQuestionId(), key -> new ArrayList<>()).add(view);
        }
        return grouped;
    }

    private String resolveState(Exam exam, ExamRecord record, LocalDateTime now) {
        if (record != null) {
            if (isSubmitted(record)) {
                return "SUBMITTED";
            }
            if (IN_PROGRESS.equals(record.getStatus())) {
                return isExpired(record, now) ? "SUBMITTED" : "IN_PROGRESS";
            }
        }
        if (now.isBefore(exam.getStartTime())) {
            return "NOT_STARTED";
        }
        if (!now.isBefore(exam.getEndTime())) {
            return "ENDED";
        }
        return "AVAILABLE";
    }

    private Long remainingSeconds(ExamRecord record, LocalDateTime now) {
        if (record == null || !IN_PROGRESS.equals(record.getStatus()) || record.getDeadline() == null) {
            return null;
        }
        long seconds = Duration.between(now, record.getDeadline()).getSeconds();
        return Math.max(seconds, 0);
    }

    private LocalDateTime calculateDeadline(LocalDateTime start, Exam exam) {
        LocalDateTime byDuration = start.plusMinutes(exam.getDurationMinutes());
        return byDuration.isBefore(exam.getEndTime()) ? byDuration : exam.getEndTime();
    }

    private boolean isExpired(ExamRecord record, LocalDateTime now) {
        return record.getDeadline() != null && now.isAfter(record.getDeadline());
    }

    private boolean isSubmitted(ExamRecord record) {
        return SUBMITTED.equals(record.getStatus()) || TIMEOUT_SUBMITTED.equals(record.getStatus());
    }

    /**
     * 当前数据模型没有独立 review_status。正常交卷在同一个事务内完成阅卷，
     * 因此用状态、交卷时间与汇总字段完整性判断是否开放详情；发布状态由 statusInfo 再校验。
     */
    private boolean isReviewReady(ExamRecord record) {
        return isSubmitted(record)
                && record.getSubmitTime() != null
                && record.getObjectiveScore() != null
                && record.getTotalScore() != null
                && record.getCorrectCount() != null
                && record.getWrongCount() != null
                && record.getUnansweredCount() != null
                && record.getQuestionCount() != null;
    }

    private ExamRecord findRecord(Long examId, Long studentId) {
        return examRecordMapper.selectOne(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getExamId, examId)
                .eq(ExamRecord::getStudentId, studentId)
                .last("LIMIT 1"));
    }

    private ExamRecord getRecordForUpdate(Long recordId, Long studentId) {
        ExamRecord record = examRecordMapper.selectOne(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getId, recordId)
                .eq(ExamRecord::getStudentId, studentId)
                .last("FOR UPDATE"));
        if (record == null) {
            throw new BusinessException(404, "考试记录不存在");
        }
        return record;
    }

    private AnswerRecord findAnswer(Long recordId, Long questionId) {
        return answerRecordMapper.selectOne(Wrappers.<AnswerRecord>lambdaQuery()
                .eq(AnswerRecord::getExamRecordId, recordId)
                .eq(AnswerRecord::getQuestionId, questionId)
                .last("LIMIT 1"));
    }

    private List<AnswerRecord> listAnswers(Long recordId) {
        return answerRecordMapper.selectList(Wrappers.<AnswerRecord>lambdaQuery()
                .eq(AnswerRecord::getExamRecordId, recordId)
                .orderByAsc(AnswerRecord::getQuestionId));
    }

    private AnswerRecord newAnswerRecord(Long recordId, PaperSnapshotItem item) {
        AnswerRecord answer = new AnswerRecord();
        answer.setExamRecordId(recordId);
        answer.setQuestionId(item.questionId());
        answer.setQuestionType(item.type());
        answer.setAnswer("");
        answer.setAnswerText(null);
        answer.setAnswerJson(null);
        answer.setIsCorrect(0);
        answer.setScore(BigDecimal.ZERO);
        answer.setQuestionScore(safeScore(item.score()));
        answer.setGradingStatus(isManualItem(item) ? ANSWER_PENDING_MANUAL : ANSWER_AUTO_GRADED);
        return answer;
    }

    private Map<Long, ExamRecord> loadRecords(Long studentId, List<Exam> exams) {
        Map<Long, ExamRecord> records = new HashMap<>();
        if (exams.isEmpty()) {
            return records;
        }
        Set<Long> examIds = exams.stream().map(Exam::getId).collect(java.util.stream.Collectors.toSet());
        examRecordMapper.selectList(Wrappers.<ExamRecord>lambdaQuery()
                .eq(ExamRecord::getStudentId, studentId)
                .in(ExamRecord::getExamId, examIds))
                .forEach(record -> records.put(record.getExamId(), record));
        return records;
    }

    private Map<Long, PaperSnapshotItem> snapshotMap(List<PaperSnapshotItem> snapshot) {
        Map<Long, PaperSnapshotItem> result = new LinkedHashMap<>();
        for (PaperSnapshotItem item : snapshot) {
            result.put(item.questionId(), item);
        }
        return result;
    }

    private List<PaperSnapshotItem> parseSnapshot(String snapshotJson) {
        if (!StringUtils.hasText(snapshotJson)) {
            return List.of();
        }
        try {
            return objectMapper.readValue(snapshotJson, new TypeReference<List<PaperSnapshotItem>>() {
            });
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "试卷快照数据异常");
        }
    }

    private JsonNode parseAnswerJsonSafe(String answerJson) {
        if (!StringUtils.hasText(answerJson)) {
            return null;
        }
        try {
            return objectMapper.readTree(answerJson);
        } catch (JsonProcessingException exception) {
            return null;
        }
    }

    private String toJsonString(JsonNode node) {
        try {
            return objectMapper.writeValueAsString(node);
        } catch (JsonProcessingException exception) {
            throw new BusinessException(500, "作答数据序列化失败");
        }
    }

    private BigDecimal safeScore(BigDecimal score) {
        return score == null ? BigDecimal.ZERO : score;
    }

    private boolean isBlankText(String value) {
        return FillAnswerGrader.isBlankValue(value);
    }

    private String stripEdges(String value) {
        if (value == null) {
            return "";
        }
        int start = 0;
        int end = value.length();
        while (start < end) {
            int cp = value.codePointAt(start);
            if (!isUnicodeWhitespace(cp)) {
                break;
            }
            start += Character.charCount(cp);
        }
        while (end > start) {
            int cp = value.codePointBefore(end);
            if (!isUnicodeWhitespace(cp)) {
                break;
            }
            end -= Character.charCount(cp);
        }
        return value.substring(start, end);
    }

    private boolean isUnicodeWhitespace(int codePoint) {
        return Character.isWhitespace(codePoint) || Character.isSpaceChar(codePoint);
    }

    private String safeText(String value) {
        return value == null ? "" : value;
    }

    private LoginUser requireStudent() {
        LoginUser user = SecurityUtils.currentUser();
        if (!"STUDENT".equals(user.role())) {
            throw new BusinessException(403, "仅学生可访问");
        }
        return user;
    }
}