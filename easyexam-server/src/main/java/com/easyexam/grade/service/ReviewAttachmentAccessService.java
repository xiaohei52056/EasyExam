package com.easyexam.grade.service;

import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.easyexam.common.BusinessException;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.exam.mapper.ExamMapper;
import com.easyexam.file.entity.AnswerAttachment;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.mapper.AnswerAttachmentMapper;
import com.easyexam.file.mapper.FileObjectMapper;
import com.easyexam.file.service.FileDownload;
import com.easyexam.file.service.FileStorageService;
import com.easyexam.question.domain.QuestionType;
import com.easyexam.security.LoginUser;
import com.easyexam.security.SecurityUtils;
import com.easyexam.student.entity.AnswerRecord;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.AnswerRecordMapper;
import com.easyexam.student.mapper.ExamRecordMapper;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * 教师人工阅卷 MEDIA 附件专用授权服务。
 *
 * <p>不修改通用文件接口的本人访问策略。这里要求同时满足：
 * 当前身份为教师、文件为 BOUND 未删除、存在 answer_attachment 绑定且答案/记录/题目一致、
 * 学生已交卷、考试归属当前教师、题目属于该考试快照且为 MEDIA 人工题、业务状态处于可阅卷/已阅卷。</p>
 */
@Service
public class ReviewAttachmentAccessService {

    private static final String TEACHER = "TEACHER";
    private static final Set<String> SUBMITTED_STATUSES = Set.of("SUBMITTED", "TIMEOUT_SUBMITTED");
    private static final Set<String> REVIEWABLE_GRADING_STATUSES = Set.of("PENDING_MANUAL", "GRADING", "COMPLETED");
    private static final String NOT_FOUND_MESSAGE = "附件不存在或无权访问";

    private final FileObjectMapper fileObjectMapper;
    private final AnswerAttachmentMapper answerAttachmentMapper;
    private final AnswerRecordMapper answerRecordMapper;
    private final ExamRecordMapper examRecordMapper;
    private final ExamMapper examMapper;
    private final FileStorageService fileStorageService;
    private final ObjectMapper objectMapper;

    public ReviewAttachmentAccessService(FileObjectMapper fileObjectMapper,
            AnswerAttachmentMapper answerAttachmentMapper, AnswerRecordMapper answerRecordMapper,
            ExamRecordMapper examRecordMapper, ExamMapper examMapper,
            FileStorageService fileStorageService, ObjectMapper objectMapper) {
        this.fileObjectMapper = fileObjectMapper;
        this.answerAttachmentMapper = answerAttachmentMapper;
        this.answerRecordMapper = answerRecordMapper;
        this.examRecordMapper = examRecordMapper;
        this.examMapper = examMapper;
        this.fileStorageService = fileStorageService;
        this.objectMapper = objectMapper;
    }

    public FileDownload downloadForReview(String fileKey) {
        LoginUser user = SecurityUtils.currentUser();
        if (user == null || user.id() == null || !TEACHER.equalsIgnoreCase(user.role())) {
            throw new BusinessException(403, "仅教师可访问阅卷附件");
        }
        String key = fileStorageService.validateFileKeyForReview(fileKey);
        FileObject file = fileObjectMapper.selectOne(
                Wrappers.<FileObject>lambdaQuery().eq(FileObject::getFileKey, key));
        if (file == null || !FileStorageService.STATUS_BOUND.equals(file.getStatus())
                || !StringUtils.hasText(file.getStoredPath())) {
            throw new BusinessException(404, NOT_FOUND_MESSAGE);
        }

        List<AnswerAttachment> attachments = answerAttachmentMapper.selectList(
                Wrappers.<AnswerAttachment>lambdaQuery().eq(AnswerAttachment::getFileId, file.getId()));
        if (attachments == null || attachments.isEmpty()) {
            throw new BusinessException(404, NOT_FOUND_MESSAGE);
        }
        AnswerAttachment attachment = null;
        for (AnswerAttachment candidate : attachments) {
            if (isAttachmentConsistent(candidate, file, user.id())) {
                attachment = candidate;
                break;
            }
        }
        if (attachment == null) {
            throw new BusinessException(404, NOT_FOUND_MESSAGE);
        }
        AnswerRecord answer = answerRecordMapper.selectById(attachment.getAnswerRecordId());
        if (answer == null
                || !Objects.equals(answer.getExamRecordId(), attachment.getExamRecordId())
                || !Objects.equals(answer.getQuestionId(), attachment.getQuestionId())
                || !isReviewableAnswer(answer)) {
            throw new BusinessException(404, NOT_FOUND_MESSAGE);
        }
        return fileStorageService.openAuthorizedFile(file);
    }

    private boolean isAttachmentConsistent(AnswerAttachment attachment, FileObject file, Long teacherId) {
        if (attachment == null || attachment.getExamRecordId() == null || attachment.getQuestionId() == null
                || attachment.getAnswerRecordId() == null) {
            return false;
        }
        if (!Objects.equals(file.getBoundRecordId(), attachment.getExamRecordId())
                || !Objects.equals(file.getBoundQuestionId(), attachment.getQuestionId())) {
            return false;
        }
        ExamRecord record = examRecordMapper.selectById(attachment.getExamRecordId());
        if (record == null || !Objects.equals(record.getId(), attachment.getExamRecordId())
                || !SUBMITTED_STATUSES.contains(record.getStatus())) {
            return false;
        }
        if (!isReviewableRecord(record)) {
            return false;
        }
        Exam exam = examMapper.selectById(record.getExamId());
        if (exam == null || !Objects.equals(exam.getPublisherId(), teacherId)) {
            return false;
        }
        PaperSnapshotItem item = findSnapshotItem(record.getPaperSnapshot(), attachment.getQuestionId());
        if (item == null) {
            return false;
        }
        QuestionType type = QuestionType.fromCodeOrNull(item.type());
        return type == QuestionType.MEDIA;
    }

    private boolean isReviewableRecord(ExamRecord record) {
        if (!StringUtils.hasText(record.getGradingStatus())) {
            return true;
        }
        String status = record.getGradingStatus().trim().toUpperCase(Locale.ROOT);
        return REVIEWABLE_GRADING_STATUSES.contains(status);
    }

    private boolean isReviewableAnswer(AnswerRecord answer) {
        if (!StringUtils.hasText(answer.getGradingStatus())) {
            return true;
        }
        String status = answer.getGradingStatus().trim().toUpperCase(Locale.ROOT);
        return "PENDING_MANUAL".equals(status) || "GRADED_MANUAL".equals(status);
    }

    private PaperSnapshotItem findSnapshotItem(String snapshot, Long questionId) {
        if (!StringUtils.hasText(snapshot)) {
            return null;
        }
        try {
            List<PaperSnapshotItem> items = objectMapper.readValue(snapshot,
                    new TypeReference<List<PaperSnapshotItem>>() {
                    });
            for (PaperSnapshotItem item : items) {
                if (item != null && Objects.equals(item.questionId(), questionId)) {
                    return item;
                }
            }
        } catch (Exception exception) {
            return null;
        }
        return null;
    }
}