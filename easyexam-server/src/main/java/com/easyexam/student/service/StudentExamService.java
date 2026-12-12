package com.easyexam.student.service;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.common.BusinessException;
import com.easyexam.common.PageResult;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.paper.entity.Paper;
import com.easyexam.paper.mapper.PaperMapper;
import com.easyexam.security.LoginUser;
import com.easyexam.security.SecurityUtils;
import com.easyexam.student.dto.StudentAnswerSaveRequest;
import com.easyexam.student.dto.StudentAnswerSaveResult;
import com.easyexam.student.dto.StudentExamDetail;
import com.easyexam.student.dto.StudentExamPaper;
import com.easyexam.student.dto.StudentExamSummary;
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
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class StudentExamService {

    private static final String IN_PROGRESS = "IN_PROGRESS";
    private static final String SUBMITTED = "SUBMITTED";
    private static final String TIMEOUT_SUBMITTED = "TIMEOUT_SUBMITTED";

    private final ExamMapper examMapper;
    private final PaperMapper paperMapper;
    private final SubjectMapper subjectMapper;
    private final ExamRecordMapper examRecordMapper;
    private final AnswerRecordMapper answerRecordMapper;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    public StudentExamService(ExamMapper examMapper, PaperMapper paperMapper, SubjectMapper subjectMapper,
            ExamRecordMapper examRecordMapper, AnswerRecordMapper answerRecordMapper,
            ObjectMapper objectMapper, Clock clock) {
        this.examMapper = examMapper;
        this.paperMapper = paperMapper;
        this.subjectMapper = subjectMapper;
        this.examRecordMapper = examRecordMapper;
        this.answerRecordMapper = answerRecordMapper;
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
                    ExamRecord record = records.get(exam.getId());
                    autoSubmitIfExpired(record, now);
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
            autoSubmitIfExpired(record, now);
        }
        return toDetail(exam, record, now);
    }

    /**
     * 开始考试。同一学生同一考试只有一条 record；重复请求返回同一条未完成记录。
     */
    @Transactional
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
            if (isSubmitted(existing)) {
                throw new BusinessException(409, "本场考试已交卷");
            }
            if (isExpired(existing, now)) {
                gradeAndSubmit(existing, now, true);
                throw new BusinessException(409, "考试已超时，系统已自动交卷");
            }
            return buildPaper(existing, now);
        }

        List<PaperSnapshotItem> snapshot = parseSnapshot(exam.getPaperSnapshot());
        if (snapshot.isEmpty()) {
            throw new BusinessException(409, "考试试卷没有题目");
        }
        ExamRecord record = new ExamRecord();
        record.setExamId(exam.getId());
        record.setStudentId(student.id());
        record.setPaperId(exam.getPaperId());
        record.setPaperSnapshot(exam.getPaperSnapshot());
        record.setStatus(IN_PROGRESS);
        record.setStartTime(now);
        record.setDeadline(calculateDeadline(now, exam));
        record.setObjectiveScore(BigDecimal.ZERO);
        record.setTotalScore(BigDecimal.ZERO);
        record.setCorrectCount(0);
        record.setWrongCount(0);
        record.setUnansweredCount(snapshot.size());
        record.setQuestionCount(snapshot.size());
        examRecordMapper.insert(record);

        for (PaperSnapshotItem item : snapshot) {
            answerRecordMapper.insert(newAnswerRecord(record.getId(), item));
        }
        return buildPaper(record, now);
    }

    /**
     * 恢复答题。只允许当前学生读取自己的记录，且记录仍在进行中。
     */
    @Transactional
    public StudentExamPaper paper(Long recordId) {
        LoginUser student = requireStudent();
        ExamRecord record = getRecordForUpdate(recordId, student.id());
        if (isSubmitted(record)) {
            throw new BusinessException(409, "本场考试已交卷");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        if (isExpired(record, now)) {
            gradeAndSubmit(record, now, true);
            throw new BusinessException(409, "考试已超时，系统已自动交卷");
        }
        return buildPaper(record, now);
    }

    /**
     * 批量保存答案。只接受题目 ID 与学生答案，不读取客户端分值或正确答案。
     */
    @Transactional
    public StudentAnswerSaveResult saveAnswers(Long recordId, StudentAnswerSaveRequest request) {
        LoginUser student = requireStudent();
        ExamRecord record = getRecordForUpdate(recordId, student.id());
        if (isSubmitted(record)) {
            throw new BusinessException(409, "本场考试已交卷，答案已锁定");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        if (isExpired(record, now)) {
            gradeAndSubmit(record, now, true);
            throw new BusinessException(409, "考试已超时，系统已自动交卷");
        }
        if (request == null || request.answers() == null || request.answers().isEmpty()) {
            throw new BusinessException(400, "答案列表不能为空");
        }

        Map<Long, PaperSnapshotItem> questions = snapshotMap(record.getPaperSnapshot());
        Set<Long> seen = new HashSet<>();
        List<StudentSavedAnswer> saved = new ArrayList<>();
        for (StudentAnswerSaveRequest.AnswerItem item : request.answers()) {
            if (item == null || item.questionId() == null) {
                throw new BusinessException(400, "题目 ID 不能为空");
            }
            if (!seen.add(item.questionId())) {
                throw new BusinessException(400, "同一道题不能重复提交答案");
            }
            PaperSnapshotItem question = questions.get(item.questionId());
            if (question == null) {
                throw new BusinessException(400, "题目不属于当前考试");
            }
            String answer = StudentAnswerGrader.normalizeForSave(
                    question.type(), item.answer(), question.options());
            AnswerRecord answerRecord = findAnswer(record.getId(), item.questionId());
            if (!StringUtils.hasText(answer)) {
                if (answerRecord != null) {
                    answerRecordMapper.deleteById(answerRecord.getId());
                }
            } else if (answerRecord == null) {
                AnswerRecord created = newAnswerRecord(record.getId(), question);
                created.setAnswer(answer);
                answerRecordMapper.insert(created);
            } else {
                answerRecord.setQuestionType(question.type());
                answerRecord.setAnswer(answer);
                answerRecord.setIsCorrect(0);
                answerRecord.setScore(BigDecimal.ZERO);
                answerRecord.setQuestionScore(question.score());
                answerRecordMapper.updateById(answerRecord);
            }
            saved.add(new StudentSavedAnswer(item.questionId(), answer, StringUtils.hasText(answer)));
        }

        List<AnswerRecord> all = listAnswers(record.getId());
        int answered = (int) all.stream().filter(answer -> StringUtils.hasText(answer.getAnswer())).count();
        int total = record.getQuestionCount() == null ? questions.size() : record.getQuestionCount();
        return new StudentAnswerSaveResult(record.getId(), answered, total - answered, saved, now);
    }

    /**
     * 手动交卷。重复调用返回已生成的成绩，不重复阅卷。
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
     * 只允许本人已交卷且阅卷完成、成绩开放的记录。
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

        Exam exam = examMapper.selectById(record.getExamId());
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        Map<Long, AnswerRecord> answerMap = listAnswers(record.getId()).stream()
                .collect(java.util.stream.Collectors.toMap(AnswerRecord::getQuestionId, answer -> answer,
                        (left, right) -> left, LinkedHashMap::new));
        List<StudentReviewQuestion> questions = new ArrayList<>();
        for (int index = 0; index < snapshot.size(); index++) {
            PaperSnapshotItem item = snapshot.get(index);
            AnswerRecord answer = answerMap.get(item.questionId());
            boolean answered = answer != null && StringUtils.hasText(answer.getAnswer());
            boolean correct = answered && answer != null && Integer.valueOf(1).equals(answer.getIsCorrect());
            BigDecimal earnedScore = answer == null || answer.getScore() == null
                    ? BigDecimal.ZERO : answer.getScore();
            String answerStatus = !answered ? "UNANSWERED" : (correct ? "CORRECT" : "WRONG");
            questions.add(new StudentReviewQuestion(
                    item.questionId(),
                    index + 1,
                    item.type(),
                    item.content(),
                    item.options() == null ? List.of() : item.options(),
                    answer == null || answer.getAnswer() == null ? "" : answer.getAnswer(),
                    item.answer(),
                    answered ? Boolean.valueOf(correct) : null,
                    earnedScore,
                    safeScore(item.score()),
                    item.analysis() == null ? "" : item.analysis(),
                    answerStatus));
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
                questions);
    }

    /**
     * 历史考试。只返回当前学生已提交的记录。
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
                gradeAndSubmit(record, now, true);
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

    private void autoSubmitIfExpired(ExamRecord record, LocalDateTime now) {
        if (record != null && IN_PROGRESS.equals(record.getStatus()) && isExpired(record, now)) {
            gradeAndSubmit(record, now, true);
        }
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
        BigDecimal total = BigDecimal.ZERO;

        for (PaperSnapshotItem item : snapshot) {
            AnswerRecord answer = answerMap.get(item.questionId());
            String raw = answer == null ? null : answer.getAnswer();
            boolean answered = StringUtils.hasText(raw);
            boolean isCorrect = answered && StudentAnswerGrader.isCorrect(item.type(), raw, item.answer());
            BigDecimal score = isCorrect ? safeScore(item.score()) : BigDecimal.ZERO;
            if (isCorrect) {
                correct++;
            } else if (answered) {
                wrong++;
            } else {
                unanswered++;
            }
            total = total.add(score);

            if (answer == null) {
                answer = newAnswerRecord(record.getId(), item);
                answer.setAnswer("");
                answerRecordMapper.insert(answer);
            }
            answer.setQuestionType(item.type());
            answer.setQuestionScore(safeScore(item.score()));
            answer.setIsCorrect(isCorrect ? 1 : 0);
            answer.setScore(score);
            answerRecordMapper.updateById(answer);
        }

        record.setStatus(timeout ? TIMEOUT_SUBMITTED : SUBMITTED);
        record.setSubmitTime(now);
        record.setObjectiveScore(total);
        record.setTotalScore(total);
        record.setCorrectCount(correct);
        record.setWrongCount(wrong);
        record.setUnansweredCount(unanswered);
        record.setQuestionCount(snapshot.size());
        examRecordMapper.updateById(record);
    }

    private StudentExamPaper buildPaper(ExamRecord record, LocalDateTime now) {
        Exam exam = examMapper.selectById(record.getExamId());
        Paper paper = exam == null ? null : paperMapper.selectById(exam.getPaperId());
        List<PaperSnapshotItem> snapshot = parseSnapshot(record.getPaperSnapshot());
        Map<Long, AnswerRecord> answers = listAnswers(record.getId()).stream()
                .collect(java.util.stream.Collectors.toMap(AnswerRecord::getQuestionId, answer -> answer,
                        (left, right) -> left, LinkedHashMap::new));
        List<StudentPaperQuestion> questions = snapshot.stream()
                .map(item -> {
                    AnswerRecord answer = answers.get(item.questionId());
                    String selected = answer == null || answer.getAnswer() == null ? "" : answer.getAnswer();
                    return new StudentPaperQuestion(
                            item.questionId(),
                            item.type(),
                            item.content(),
                            item.options() == null ? List.of() : item.options(),
                            safeScore(item.score()),
                            item.sortOrder(),
                            selected,
                            StringUtils.hasText(selected));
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
                remainingSeconds(record, now));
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
        return new StudentResult(
                record.getId(),
                record.getExamId(),
                exam == null ? "考试 " + record.getExamId() : exam.getTitle(),
                record.getStatus(),
                record.getStartTime(),
                record.getDeadline(),
                record.getSubmitTime(),
                record.getObjectiveScore() == null ? BigDecimal.ZERO : record.getObjectiveScore(),
                record.getTotalScore() == null ? BigDecimal.ZERO : record.getTotalScore(),
                record.getCorrectCount() == null ? 0 : record.getCorrectCount(),
                record.getWrongCount() == null ? 0 : record.getWrongCount(),
                record.getUnansweredCount() == null ? 0 : record.getUnansweredCount(),
                record.getQuestionCount() == null ? 0 : record.getQuestionCount());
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
     * 因此用状态、交卷时间与汇总字段完整性判断是否开放详情。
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
        answer.setIsCorrect(0);
        answer.setScore(BigDecimal.ZERO);
        answer.setQuestionScore(safeScore(item.score()));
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

    private Map<Long, PaperSnapshotItem> snapshotMap(String snapshotJson) {
        Map<Long, PaperSnapshotItem> result = new LinkedHashMap<>();
        for (PaperSnapshotItem item : parseSnapshot(snapshotJson)) {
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

    private BigDecimal safeScore(BigDecimal score) {
        return score == null ? BigDecimal.ZERO : score;
    }

    private LoginUser requireStudent() {
        LoginUser user = SecurityUtils.currentUser();
        if (!"STUDENT".equals(user.role())) {
            throw new BusinessException(403, "仅学生可访问");
        }
        return user;
    }
}
