package com.easyexam.file.storage;

import java.io.InputStream;

/**
 * 可替换的文件存储抽象。业务层只依赖随机 storageKey，不接触物理路径或云厂商 SDK。
 */
public interface FileStorageProvider {

    String providerName();

    /**
     * 将输入流写入存储。调用方负责在失败或数据库补偿时调用 delete。
     */
    void store(String storageKey, InputStream content, long sizeBytes, String contentType);

    /**
     * 打开文件内容。对象不存在时抛出 {@link FileStorageException#notFound()} 为 true 的异常。
     */
    InputStream open(String storageKey);

    /**
     * 删除对象，返回是否实际删除；对象本来不存在时返回 false（视为幂等成功）。
     */
    boolean delete(String storageKey);

    boolean exists(String storageKey);
}