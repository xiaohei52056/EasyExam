package com.easyexam.file.storage;

import java.io.InputStream;

/**
 * CloudBase / 对象存储的最小客户端契约。
 *
 * 生产接入时提供真实实现（例如在独立模块或配置中声明为 Spring Bean），
 * 由 {@link CloudBaseFileStorageProvider} 负责把存储键与桶配置委托给客户端。
 * 当前仓库不内置任何云厂商 SDK 依赖，默认实现明确返回不可用，禁止静默回退本地存储。
 */
public interface CloudStorageClient {

    void putObject(String bucket, String objectKey, InputStream content, long sizeBytes, String contentType);

    InputStream getObject(String bucket, String objectKey);

    boolean deleteObject(String bucket, String objectKey);

    boolean objectExists(String bucket, String objectKey);
}