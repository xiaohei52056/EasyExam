package com.easyexam.file.config;

import java.util.Locale;

import com.easyexam.file.storage.CloudBaseFileStorageProvider;
import com.easyexam.file.storage.CloudStorageClient;
import com.easyexam.file.storage.FileStorageProvider;
import com.easyexam.file.storage.LocalFileStorageProvider;

/**
 * 按显式配置创建存储适配器；未知或缺失的配置直接启动失败，禁止自动回退。
 */
public final class FileStorageProviders {

    private FileStorageProviders() {
    }

    public static FileStorageProvider create(FileStorageProperties properties, CloudStorageClient cloudClient) {
        if (properties == null) {
            throw new IllegalStateException("文件存储配置缺失");
        }
        String rawType = properties.getStorageType();
        if (rawType == null || rawType.isBlank()) {
            throw new IllegalStateException("easyexam.file.storage-type 未配置");
        }
        String type = rawType.trim().toUpperCase(Locale.ROOT);
        return switch (type) {
            case "LOCAL" -> new LocalFileStorageProvider(
                    properties.getLocal() == null ? null : properties.getLocal().getRoot());
            case "CLOUDBASE" -> new CloudBaseFileStorageProvider(properties.getCloudbase(), cloudClient);
            default -> throw new IllegalStateException("不支持的 easyexam.file.storage-type: " + rawType);
        };
    }
}