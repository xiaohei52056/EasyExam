package com.easyexam.file.storage;

import java.io.InputStream;

import com.easyexam.file.config.FileStorageProperties;

/**
 * CloudBase 生产适配器：只使用注入的 {@link CloudStorageClient} 与显式配置，
 * 不包含本地磁盘回退，也不输出密钥。
 */
public class CloudBaseFileStorageProvider implements FileStorageProvider {

    public static final String PROVIDER_NAME = "CLOUDBASE";

    private final CloudStorageClient client;
    private final String bucket;

    public CloudBaseFileStorageProvider(FileStorageProperties.CloudBase config, CloudStorageClient client) {
        if (config == null) {
            throw new IllegalStateException("CloudBase 存储配置缺失，禁止回退到本地存储");
        }
        requireText(config.getEnvId(), "easyexam.file.cloudbase.env-id");
        requireText(config.getBucket(), "easyexam.file.cloudbase.bucket");
        requireText(config.getRegion(), "easyexam.file.cloudbase.region");
        requireText(config.getSecretId(), "easyexam.file.cloudbase.secret-id");
        requireText(config.getSecretKey(), "easyexam.file.cloudbase.secret-key");
        this.bucket = config.getBucket().trim();
        this.client = client == null ? new UnavailableCloudStorageClient() : client;
    }

    private static void requireText(String value, String propertyName) {
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("CloudBase 存储配置缺失: " + propertyName + "，禁止回退到本地存储");
        }
    }

    @Override
    public String providerName() {
        return PROVIDER_NAME;
    }

    @Override
    public void store(String storageKey, InputStream content, long sizeBytes, String contentType) {
        try {
            client.putObject(bucket, storageKey, content, sizeBytes, contentType);
        } catch (FileStorageUnavailableException ex) {
            throw ex;
        } catch (FileStorageException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            throw new FileStorageException("CloudBase 上传失败", ex);
        }
    }

    @Override
    public InputStream open(String storageKey) {
        try {
            return client.getObject(bucket, storageKey);
        } catch (FileStorageException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            throw new FileStorageException("CloudBase 读取失败", ex);
        }
    }

    @Override
    public boolean delete(String storageKey) {
        try {
            return client.deleteObject(bucket, storageKey);
        } catch (FileStorageException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            throw new FileStorageException("CloudBase 删除失败", ex);
        }
    }

    @Override
    public boolean exists(String storageKey) {
        try {
            return client.objectExists(bucket, storageKey);
        } catch (FileStorageException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            throw new FileStorageException("CloudBase 查询失败", ex);
        }
    }
}