package com.easyexam.file.service;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.easyexam.common.BusinessException;
import com.easyexam.file.dto.FileDeleteResponse;
import com.easyexam.file.dto.FileUploadResponse;
import com.easyexam.file.entity.AnswerAttachment;
import com.easyexam.file.entity.FileObject;
import com.easyexam.file.mapper.AnswerAttachmentMapper;
import com.easyexam.file.mapper.FileObjectMapper;
import com.easyexam.file.storage.FileStorageException;
import com.easyexam.file.storage.FileStorageProvider;
import com.easyexam.file.validation.FileValidationService;
import com.easyexam.file.validation.ValidatedFile;
import com.easyexam.security.LoginUser;
import com.easyexam.security.SecurityUtils;

/**
 * 文件元数据与对象存储编排：上传补偿、下载鉴权、两阶段引用保护删除。
 */
@Service
public class FileStorageService {

    private static final Logger log = LoggerFactory.getLogger(FileStorageService.class);
    private static final Pattern FILE_KEY_PATTERN = Pattern.compile("^f_[0-9a-f]{32}$");
    private static final DateTimeFormatter MONTH_PATH = DateTimeFormatter.ofPattern("yyyy/MM");

    public static final String STATUS_TEMP = "TEMP";
    public static final String STATUS_PENDING_DELETE = "PENDING_DELETE";
    public static final String STATUS_DELETED = "DELETED";
    public static final String STATUS_BOUND = "BOUND";

    /** 答卷附件及其文件对象（供答题服务做权限、类型、大小校验与回显）。 */
    public record AttachmentFile(AnswerAttachment attachment, FileObject file) {
    }

    private final FileValidationService validationService;
    private final FileStorageProvider storageProvider;
    private final FileObjectMapper fileObjectMapper;
    private final AnswerAttachmentMapper answerAttachmentMapper;
    private final FileAccessPolicy accessPolicy;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;

    public FileStorageService(FileValidationService validationService,
                              FileStorageProvider storageProvider,
                              FileObjectMapper fileObjectMapper,
                              AnswerAttachmentMapper answerAttachmentMapper,
                              FileAccessPolicy accessPolicy,
                              PlatformTransactionManager transactionManager,
                              Clock clock) {
        this.validationService = validationService;
        this.storageProvider = storageProvider;
        this.fileObjectMapper = fileObjectMapper;
        this.answerAttachmentMapper = answerAttachmentMapper;
        this.accessPolicy = accessPolicy;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
        this.clock = clock;
    }

    public FileUploadResponse upload(MultipartFile file, String kindHint) {
        LoginUser user = SecurityUtils.currentUser();
        ValidatedFile validated = validationService.validate(file, kindHint);
        LocalDateTime now = LocalDateTime.now(clock);
        String fileKey = "f_" + compactUuid();
        String storageKey = LocalDate.now(clock).format(MONTH_PATH) + "/" + compactUuid() + "." + validated.extension();

        try {
            storageProvider.store(storageKey, new ByteArrayInputStream(validated.content()),
                    validated.sizeBytes(), validated.contentType());
        } catch (FileStorageException ex) {
            log.warn("文件写入存储失败 fileKey={}", fileKey);
            throw storageBusinessError(ex);
        }

        FileObject entity = new FileObject();
        entity.setFileKey(fileKey);
        entity.setOriginalName(validated.originalName());
        entity.setStoredPath(storageKey);
        entity.setContentType(validated.contentType());
        entity.setFileKind(validated.kind().name());
        entity.setSizeBytes(validated.sizeBytes());
        entity.setSha256(validated.sha256());
        entity.setUploaderId(user.id());
        entity.setStatus(STATUS_TEMP);
        entity.setStorageProvider(storageProvider.providerName());
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);

        try {
            int inserted = fileObjectMapper.insert(entity);
            if (inserted != 1) {
                throw new IllegalStateException("文件元数据写入行数异常");
            }
        } catch (RuntimeException ex) {
            compensateStoredObject(storageKey, fileKey);
            log.error("文件元数据保存失败，已尝试补偿删除物理对象 fileKey={}", fileKey, ex);
            throw new BusinessException(500, "文件保存失败，请稍后重试");
        }
        return toUploadResponse(entity);
    }

    public FileDownload download(String fileKey) {
        String key = requireValidFileKey(fileKey);
        LoginUser user = SecurityUtils.currentUser();
        FileObject file = fileObjectMapper.selectOne(
                Wrappers.<FileObject>lambdaQuery().eq(FileObject::getFileKey, key));
        if (file == null || !accessPolicy.canRead(file, user) || !isReadableStatus(file.getStatus())) {
            throw new BusinessException(404, "文件不存在或无权访问");
        }
        return openAuthorizedFile(file);
    }

    /**
     * 供专用授权服务在完成独立业务鉴权后打开已确认可读的文件内容。
     * 调用方必须先完成归属、绑定、考试与状态校验；通用文件接口仍走 download() 的本人策略。
     */
    public FileDownload openAuthorizedFile(FileObject file) {
        if (file == null || !isReadableStatus(file.getStatus())) {
            throw new BusinessException(404, "文件不存在或无权访问");
        }
        try {
            InputStream content = storageProvider.open(file.getStoredPath());
            if (content == null) {
                throw new BusinessException(404, "文件内容不存在或已失效");
            }
            return new FileDownload(file, content);
        } catch (FileStorageException ex) {
            if (ex.isNotFound()) {
                throw new BusinessException(404, "文件内容不存在或已失效");
            }
            log.warn("文件读取失败 fileKey={}", file.getFileKey());
            throw storageBusinessError(ex);
        }
    }

    public String validateFileKeyForReview(String fileKey) {
        return requireValidFileKey(fileKey);
    }

    public FileDeleteResponse delete(String fileKey) {
        String key = requireValidFileKey(fileKey);
        LoginUser user = SecurityUtils.currentUser();
        DeleteState state;
        try {
            state = transactionTemplate.execute(status -> prepareDelete(key, user));
        } catch (BusinessException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            log.error("文件删除准备阶段失败 fileKey={}", key, ex);
            throw new BusinessException(500, "文件删除失败，请稍后重试");
        }
        if (state == null) {
            throw new BusinessException(500, "文件删除失败，请稍后重试");
        }
        if (state.alreadyDeleted()) {
            return new FileDeleteResponse(key, key, STATUS_DELETED);
        }

        boolean removed;
        try {
            removed = storageProvider.delete(state.file().getStoredPath());
        } catch (RuntimeException ex) {
            log.warn("文件物理对象删除失败，记录保持待删除状态 fileKey={}", key);
            throw new BusinessException(503, "文件删除失败，请稍后重试");
        }
        if (!removed) {
            log.info("文件物理对象已不存在，继续收敛元数据 fileKey={}", key);
        }

        try {
            transactionTemplate.executeWithoutResult(status -> finalizeDelete(key));
        } catch (RuntimeException ex) {
            log.error("文件物理对象已删除但元数据收敛失败，保留待删除状态供重试 fileKey={}", key, ex);
            throw new BusinessException(503, "文件删除状态更新失败，请稍后重试");
        }
        return new FileDeleteResponse(key, key, STATUS_DELETED);
    }

    /**
     * 查询某道答题记录已绑定的附件（含文件对象），按展示顺序返回。
     */
    public List<AttachmentFile> listAttachmentsForAnswer(Long answerRecordId) {
        if (answerRecordId == null) {
            return List.of();
        }
        List<AnswerAttachment> attachments = answerAttachmentMapper.selectList(
                Wrappers.<AnswerAttachment>lambdaQuery()
                        .eq(AnswerAttachment::getAnswerRecordId, answerRecordId)
                        .orderByAsc(AnswerAttachment::getSortOrder)
                        .orderByAsc(AnswerAttachment::getId));
        return withFiles(attachments);
    }

    /**
     * 查询某场考试记录已绑定的全部附件（含文件对象），用于学生答题页回显本人附件元数据。
     */
    public List<AttachmentFile> listAttachmentsForExamRecord(Long examRecordId) {
        if (examRecordId == null) {
            return List.of();
        }
        List<AnswerAttachment> attachments = answerAttachmentMapper.selectList(
                Wrappers.<AnswerAttachment>lambdaQuery()
                        .eq(AnswerAttachment::getExamRecordId, examRecordId)
                        .orderByAsc(AnswerAttachment::getQuestionId)
                        .orderByAsc(AnswerAttachment::getSortOrder)
                        .orderByAsc(AnswerAttachment::getId));
        return withFiles(attachments);
    }

    /**
     * 统计同一考试记录中除指定答题记录外，其他题目已绑定附件的总字节数（用于单场 200MB 配额）。
     */
    public long sumBoundBytesForExamRecordExcludingAnswer(Long examRecordId, Long excludeAnswerRecordId) {
        if (examRecordId == null || excludeAnswerRecordId == null) {
            return 0L;
        }
        Long sum = answerAttachmentMapper.sumBoundBytesForExamRecordExcludingAnswer(examRecordId, excludeAnswerRecordId);
        return sum == null ? 0L : sum;
    }

    /**
     * 锁定并校验可绑定的 TEMP 文件：必须由当前学生上传、状态为 TEMP、未绑定任何记录且无附件引用。
     * 不存在或非本人上传统一返回 404，避免泄露他人文件是否存在。
     */
    public FileObject lockOwnedTempFileForBinding(String fileKey, Long uploaderId) {
        String key = requireValidFileKey(fileKey);
        if (uploaderId == null) {
            throw new BusinessException(404, "附件不存在或无权使用");
        }
        FileObject file = fileObjectMapper.selectByFileKeyForUpdate(key);
        if (file == null || !uploaderId.equals(file.getUploaderId())) {
            throw new BusinessException(404, "附件不存在或无权使用");
        }
        if (STATUS_DELETED.equals(file.getStatus()) || STATUS_PENDING_DELETE.equals(file.getStatus())) {
            throw new BusinessException(409, "附件已删除或不可用");
        }
        if (!STATUS_TEMP.equals(file.getStatus())
                || file.getBoundRecordId() != null
                || file.getBoundQuestionId() != null
                || hasAnswerReference(file.getId())) {
            throw new BusinessException(409, "附件已绑定其他作答记录，不能重复使用");
        }
        return file;
    }

    /**
     * 同步一道答题记录的附件绑定关系（幂等）。
     *
     * <p>desiredFiles 为本次最终应保留的文件（新的 TEMP 文件已由调用方锁定校验；已有 BOUND 文件沿用原对象）。
     * 旧附件仅解除当前答题记录的关联并回退为 TEMP（保留物理文件，学生可自行删除或再次使用）；
     * 不会触碰其他答题记录的附件。任何一步失败都会随外层事务整体回滚。</p>
     */
    public void syncAnswerAttachments(Long answerRecordId, Long examRecordId, Long questionId,
                                      List<FileObject> desiredFiles, LocalDateTime now) {
        if (answerRecordId == null || examRecordId == null || questionId == null) {
            throw new BusinessException(400, "附件绑定参数不完整");
        }
        List<FileObject> desired = desiredFiles == null ? List.of() : desiredFiles;
        Set<Long> desiredFileIds = new HashSet<>();
        for (FileObject file : desired) {
            if (file == null || file.getId() == null) {
                throw new BusinessException(400, "附件标识无效");
            }
            if (!desiredFileIds.add(file.getId())) {
                throw new BusinessException(400, "附件标识不能重复");
            }
        }

        List<AttachmentFile> existing = listAttachmentsForAnswer(answerRecordId);
        Map<Long, AttachmentFile> existingByFileId = new HashMap<>();
        for (AttachmentFile item : existing) {
            if (item.attachment() != null && item.attachment().getFileId() != null) {
                existingByFileId.put(item.attachment().getFileId(), item);
            }
        }

        // 先校验所有新增/沿用文件状态与归属，再改动旧绑定，避免校验失败时出现部分解绑。
        for (FileObject file : desired) {
            AttachmentFile already = existingByFileId.get(file.getId());
            if (already != null) {
                AnswerAttachment attachment = already.attachment();
                if (attachment == null
                        || !examRecordId.equals(attachment.getExamRecordId())
                        || !questionId.equals(attachment.getQuestionId())) {
                    throw new BusinessException(409, "附件绑定状态异常，请重新保存");
                }
                continue;
            }
            if (!STATUS_TEMP.equals(file.getStatus())
                    || file.getBoundRecordId() != null
                    || file.getBoundQuestionId() != null) {
                throw new BusinessException(409, "附件已绑定其他作答记录，不能重复使用");
            }
        }

        for (AttachmentFile item : existing) {
            if (item.attachment() == null) {
                continue;
            }
            if (!desiredFileIds.contains(item.attachment().getFileId())) {
                releaseAttachment(item, now);
            }
        }

        LocalDateTime effectiveNow = now == null ? LocalDateTime.now(clock) : now;
        for (int index = 0; index < desired.size(); index++) {
            FileObject file = desired.get(index);
            AttachmentFile already = existingByFileId.get(file.getId());
            if (already != null) {
                AnswerAttachment attachment = already.attachment();
                if (!examRecordId.equals(attachment.getExamRecordId()) || !questionId.equals(attachment.getQuestionId())) {
                    throw new BusinessException(409, "附件绑定状态异常，请重新保存");
                }
                int nextOrder = index;
                if (attachment.getSortOrder() == null || attachment.getSortOrder() != nextOrder) {
                    attachment.setSortOrder(nextOrder);
                    attachment.setUpdatedAt(effectiveNow);
                    if (answerAttachmentMapper.updateById(attachment) != 1) {
                        throw new IllegalStateException("更新附件顺序失败");
                    }
                }
                continue;
            }

            if (!STATUS_TEMP.equals(file.getStatus())
                    || file.getBoundRecordId() != null
                    || file.getBoundQuestionId() != null) {
                throw new BusinessException(409, "附件已绑定其他作答记录，不能重复使用");
            }
            AnswerAttachment attachment = new AnswerAttachment();
            attachment.setAnswerRecordId(answerRecordId);
            attachment.setExamRecordId(examRecordId);
            attachment.setQuestionId(questionId);
            attachment.setFileId(file.getId());
            attachment.setSortOrder(index);
            attachment.setCreatedAt(effectiveNow);
            attachment.setUpdatedAt(effectiveNow);
            if (answerAttachmentMapper.insert(attachment) != 1) {
                throw new IllegalStateException("写入附件绑定失败");
            }
            file.setStatus(STATUS_BOUND);
            file.setBoundRecordId(examRecordId);
            file.setBoundQuestionId(questionId);
            file.setUpdatedAt(effectiveNow);
            if (fileObjectMapper.updateById(file) != 1) {
                throw new IllegalStateException("更新附件绑定状态失败");
            }
        }
    }

    /** 清除一道答题记录的全部附件关联，并把不再被引用的文件回退为 TEMP。 */
    public void clearAnswerAttachments(Long answerRecordId, LocalDateTime now) {
        if (answerRecordId == null) {
            return;
        }
        LocalDateTime effectiveNow = now == null ? LocalDateTime.now(clock) : now;
        for (AttachmentFile item : listAttachmentsForAnswer(answerRecordId)) {
            if (item.attachment() != null) {
                releaseAttachment(item, effectiveNow);
            }
        }
    }

    private void releaseAttachment(AttachmentFile item, LocalDateTime now) {
        AnswerAttachment attachment = item.attachment();
        if (attachment == null || attachment.getId() == null) {
            return;
        }
        answerAttachmentMapper.deleteById(attachment.getId());
        FileObject file = item.file();
        if (file == null || file.getId() == null) {
            return;
        }
        Long remaining = answerAttachmentMapper.selectCount(
                Wrappers.<AnswerAttachment>lambdaQuery().eq(AnswerAttachment::getFileId, file.getId()));
        if (remaining != null && remaining > 0) {
            return;
        }
        if (STATUS_BOUND.equals(file.getStatus())) {
            file.setStatus(STATUS_TEMP);
            file.setBoundRecordId(null);
            file.setBoundQuestionId(null);
            file.setUpdatedAt(now);
            // MyBatis-Plus 默认忽略 null 字段，必须用显式 UPDATE 清空 bound_* 两列。
            int updated = fileObjectMapper.releaseBindingToTemp(file.getId(), now);
            if (updated != 1) {
                throw new IllegalStateException("释放附件绑定状态失败");
            }
        }
    }

    private List<AttachmentFile> withFiles(List<AnswerAttachment> attachments) {
        if (attachments == null || attachments.isEmpty()) {
            return List.of();
        }
        List<Long> fileIds = attachments.stream()
                .map(AnswerAttachment::getFileId)
                .filter(java.util.Objects::nonNull)
                .distinct()
                .toList();
        Map<Long, FileObject> files = new HashMap<>();
        if (!fileIds.isEmpty()) {
            List<FileObject> loaded = fileObjectMapper.selectBatchIds(fileIds);
            if (loaded != null) {
                for (FileObject file : loaded) {
                    if (file != null && file.getId() != null) {
                        files.put(file.getId(), file);
                    }
                }
            }
        }
        List<AttachmentFile> result = new ArrayList<>();
        for (AnswerAttachment attachment : attachments) {
            FileObject file = attachment == null ? null : files.get(attachment.getFileId());
            if (attachment != null && file != null) {
                result.add(new AttachmentFile(attachment, file));
            }
        }
        return result;
    }

    private DeleteState prepareDelete(String fileKey, LoginUser user) {
        FileObject file = fileObjectMapper.selectByFileKeyForUpdate(fileKey);
        if (file == null || user.id() == null || !user.id().equals(file.getUploaderId())) {
            throw new BusinessException(404, "文件不存在或无权访问");
        }
        if (STATUS_DELETED.equals(file.getStatus())) {
            return new DeleteState(file, true);
        }
        if (isBound(file)) {
            throw new BusinessException(409, "文件已被作答记录或题目引用，不能删除");
        }
        if (hasAnswerReference(file.getId())) {
            throw new BusinessException(409, "文件已被作答记录引用，不能删除");
        }
        if (STATUS_PENDING_DELETE.equals(file.getStatus())) {
            return new DeleteState(file, false);
        }
        if (!STATUS_TEMP.equals(file.getStatus())) {
            throw new BusinessException(409, "当前文件状态不允许删除");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        file.setStatus(STATUS_PENDING_DELETE);
        file.setUpdatedAt(now);
        int updated = fileObjectMapper.updateById(file);
        if (updated != 1) {
            throw new IllegalStateException("更新待删除状态失败");
        }
        return new DeleteState(file, false);
    }

    private void finalizeDelete(String fileKey) {
        FileObject latest = fileObjectMapper.selectByFileKeyForUpdate(fileKey);
        if (latest == null) {
            log.warn("文件删除收敛阶段未找到元数据 fileKey={}", fileKey);
            return;
        }
        if (!STATUS_DELETED.equals(latest.getStatus())) {
            latest.setStatus(STATUS_DELETED);
            latest.setUpdatedAt(LocalDateTime.now(clock));
            fileObjectMapper.updateById(latest);
        }
    }

    private boolean isBound(FileObject file) {
        return STATUS_BOUND.equals(file.getStatus()) || file.getBoundRecordId() != null || file.getBoundQuestionId() != null;
    }

    private boolean hasAnswerReference(Long fileId) {
        if (fileId == null) {
            return true;
        }
        Long count = answerAttachmentMapper.selectCount(
                Wrappers.<AnswerAttachment>lambdaQuery().eq(AnswerAttachment::getFileId, fileId));
        return count != null && count > 0;
    }

    private boolean isReadableStatus(String status) {
        return STATUS_TEMP.equals(status) || STATUS_BOUND.equals(status);
    }

    private String requireValidFileKey(String fileKey) {
        if (!StringUtils.hasText(fileKey) || !FILE_KEY_PATTERN.matcher(fileKey).matches()) {
            throw new BusinessException(400, "非法文件标识");
        }
        return fileKey;
    }

    private BusinessException storageBusinessError(FileStorageException ex) {
        if (ex.isNotFound()) {
            return new BusinessException(404, "文件内容不存在或已失效");
        }
        return new BusinessException(503, "文件存储服务暂时不可用");
    }

    private void compensateStoredObject(String storageKey, String fileKey) {
        try {
            boolean deleted = storageProvider.delete(storageKey);
            if (!deleted) {
                log.warn("补偿删除时物理对象已不存在 fileKey={}", fileKey);
            }
        } catch (RuntimeException ex) {
            log.warn("补偿删除物理对象失败，需人工清理 fileKey={}", fileKey);
        }
    }

    private FileUploadResponse toUploadResponse(FileObject entity) {
        return new FileUploadResponse(
                entity.getFileKey(),
                entity.getFileKey(),
                entity.getFileKind(),
                entity.getOriginalName(),
                entity.getContentType(),
                entity.getSizeBytes(),
                entity.getSha256(),
                entity.getStatus(),
                entity.getCreatedAt(),
                "/api/files/" + entity.getFileKey()
        );
    }

    private static String compactUuid() {
        return UUID.randomUUID().toString().replace("-", "");
    }

    private record DeleteState(FileObject file, boolean alreadyDeleted) {
    }
}