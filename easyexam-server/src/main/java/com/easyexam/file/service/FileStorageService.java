package com.easyexam.file.service;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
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
            log.warn("文件读取失败 fileKey={}", key);
            throw storageBusinessError(ex);
        }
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