package com.easyexam.file.storage;

import java.io.InputStream;

/**
 * 默认云存储客户端：未接入真实 SDK/凭证时所有操作均返回“暂不可用”。
 */
public class UnavailableCloudStorageClient implements CloudStorageClient {

    private static final String MESSAGE = "CloudBase 存储适配器尚未配置真实客户端，当前不可用";

    @Override
    public void putObject(String bucket, String objectKey, InputStream content, long sizeBytes, String contentType) {
        throw new FileStorageUnavailableException(MESSAGE);
    }

    @Override
    public InputStream getObject(String bucket, String objectKey) {
        throw new FileStorageUnavailableException(MESSAGE);
    }

    @Override
    public boolean deleteObject(String bucket, String objectKey) {
        throw new FileStorageUnavailableException(MESSAGE);
    }

    @Override
    public boolean objectExists(String bucket, String objectKey) {
        throw new FileStorageUnavailableException(MESSAGE);
    }
}