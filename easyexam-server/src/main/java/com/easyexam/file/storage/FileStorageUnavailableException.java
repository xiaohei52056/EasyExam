package com.easyexam.file.storage;

/**
 * 生产存储适配器缺少真实凭证或实现时抛出，映射为可重试的 503，绝不回退到本地磁盘。
 */
public class FileStorageUnavailableException extends FileStorageException {

    public FileStorageUnavailableException(String message) {
        super(message);
    }
}