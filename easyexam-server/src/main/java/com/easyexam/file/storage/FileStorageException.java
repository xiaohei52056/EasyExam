package com.easyexam.file.storage;

/**
 * 存储提供者层的受控异常，不携带物理路径或凭证。
 */
public class FileStorageException extends RuntimeException {

    private final boolean notFound;

    public FileStorageException(String message) {
        this(message, false, null);
    }

    public FileStorageException(String message, Throwable cause) {
        this(message, false, cause);
    }

    public FileStorageException(String message, boolean notFound) {
        this(message, notFound, null);
    }

    private FileStorageException(String message, boolean notFound, Throwable cause) {
        super(message, cause);
        this.notFound = notFound;
    }

    public static FileStorageException notFound(String message) {
        return new FileStorageException(message, true);
    }

    public boolean isNotFound() {
        return notFound;
    }
}