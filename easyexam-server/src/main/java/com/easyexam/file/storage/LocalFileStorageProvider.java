package com.easyexam.file.storage;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.regex.Pattern;

/**
 * 本地开发存储适配器。根目录强制为仓库外路径，所有 storageKey 都限制在根目录内。
 */
public class LocalFileStorageProvider implements FileStorageProvider {

    public static final String PROVIDER_NAME = "LOCAL";
    private static final Pattern SAFE_KEY = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9/_.-]{0,300}$");

    private final Path root;

    public LocalFileStorageProvider(String rootPath) {
        if (rootPath == null || rootPath.isBlank()) {
            throw new IllegalStateException("本地文件存储根目录未配置: easyexam.file.local.root");
        }
        Path candidate = Paths.get(rootPath.trim()).toAbsolutePath().normalize();
        assertOutsideGitRepository(candidate);
        try {
            Files.createDirectories(candidate);
        } catch (IOException ex) {
            throw new IllegalStateException("无法创建本地文件存储根目录", ex);
        }
        if (!Files.isDirectory(candidate) || !Files.isWritable(candidate)) {
            throw new IllegalStateException("本地文件存储根目录不可写");
        }
        this.root = candidate;
    }

    private static void assertOutsideGitRepository(Path candidate) {
        Path probe = candidate;
        while (probe != null) {
            if (Files.exists(probe.resolve(".git"))) {
                throw new IllegalStateException("文件存储根目录不能位于 Git 仓库内");
            }
            probe = probe.getParent();
        }
    }

    public Path root() {
        return root;
    }

    @Override
    public String providerName() {
        return PROVIDER_NAME;
    }

    @Override
    public void store(String storageKey, InputStream content, long sizeBytes, String contentType) {
        Path target = resolveSafe(storageKey);
        if (content == null) {
            throw new FileStorageException("文件内容为空");
        }
        Path temp = null;
        try {
            Files.createDirectories(target.getParent());
            temp = Files.createTempFile(target.getParent(), ".upload-", ".tmp");
            try (OutputStream out = Files.newOutputStream(temp)) {
                content.transferTo(out);
            }
            if (sizeBytes >= 0 && Files.size(temp) != sizeBytes) {
                throw new FileStorageException("写入字节数与预期不一致");
            }
            try {
                Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
            }
            temp = null;
        } catch (IOException ex) {
            throw new FileStorageException("本地文件写入失败", ex);
        } finally {
            if (temp != null) {
                try {
                    Files.deleteIfExists(temp);
                } catch (IOException ignored) {
                    // 清理临时文件失败不影响受控异常返回
                }
            }
        }
    }

    @Override
    public InputStream open(String storageKey) {
        Path target = resolveSafe(storageKey);
        if (!Files.isRegularFile(target)) {
            throw FileStorageException.notFound("文件对象不存在");
        }
        try {
            return Files.newInputStream(target);
        } catch (IOException ex) {
            throw new FileStorageException("本地文件读取失败", ex);
        }
    }

    @Override
    public boolean delete(String storageKey) {
        Path target = resolveSafe(storageKey);
        try {
            if (!Files.exists(target)) {
                return false;
            }
            if (!Files.isRegularFile(target)) {
                throw new FileStorageException("存储键指向的不是普通文件");
            }
            return Files.deleteIfExists(target);
        } catch (IOException ex) {
            throw new FileStorageException("本地文件删除失败", ex);
        }
    }

    @Override
    public boolean exists(String storageKey) {
        return Files.isRegularFile(resolveSafe(storageKey));
    }

    Path resolveSafe(String storageKey) {
        if (storageKey == null || storageKey.isBlank()) {
            throw new FileStorageException("非法存储键");
        }
        if (storageKey.contains("\\") || storageKey.startsWith("/") || storageKey.endsWith("/")
                || storageKey.contains("//") || storageKey.contains("..")
                || !SAFE_KEY.matcher(storageKey).matches()) {
            throw new FileStorageException("非法存储键");
        }
        for (String segment : storageKey.split("/")) {
            if (segment.isBlank() || ".".equals(segment) || "..".equals(segment)) {
                throw new FileStorageException("非法存储键");
            }
        }
        Path target = root.resolve(storageKey).normalize();
        if (!target.startsWith(root) || target.equals(root)) {
            throw new FileStorageException("非法存储键");
        }
        return target;
    }
}