package com.easyexam.grade.dto;

import java.util.List;

/**
 * 批量发布结果。单事务执行，逐条检查；未就绪记录不发布但必须返回明确 ID，保证可追溯。
 */
public record BatchReleaseResult(
        Long examId,
        Integer submittedCount,
        Integer releasedCount,
        Integer alreadyPublishedCount,
        Integer skippedPendingCount,
        List<Long> releasedRecordIds,
        List<Long> alreadyPublishedRecordIds,
        List<Long> skippedRecordIds
) {
    public BatchReleaseResult {
        releasedRecordIds = releasedRecordIds == null ? List.of() : List.copyOf(releasedRecordIds);
        alreadyPublishedRecordIds = alreadyPublishedRecordIds == null ? List.of() : List.copyOf(alreadyPublishedRecordIds);
        skippedRecordIds = skippedRecordIds == null ? List.of() : List.copyOf(skippedRecordIds);
    }
}