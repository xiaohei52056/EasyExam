package com.easyexam.file.storage;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.easyexam.file.config.FileStorageProperties;
import com.easyexam.file.config.FileStorageProviders;

class LocalFileStorageProviderTest {

    @TempDir
    Path tempDir;

    @Test
    void storeOpenExistsDeleteRoundTrip() throws IOException {
        Path root = tempDir.resolve("storage");
        LocalFileStorageProvider provider = new LocalFileStorageProvider(root.toString());
        byte[] content = "local storage body".getBytes(StandardCharsets.UTF_8);
        String key = "2026/12/0123456789abcdef0123456789abcdef.txt";

        provider.store(key, new ByteArrayInputStream(content), content.length, "text/plain");

        assertTrue(provider.exists(key));
        assertTrue(Files.isRegularFile(root.resolve(key)));
        assertArrayEquals(content, TestBytes.read(provider.open(key)));
        assertTrue(provider.delete(key));
        assertFalse(provider.exists(key));
        assertFalse(provider.delete(key));
        try (Stream<Path> files = Files.walk(root)) {
            List<Path> leftovers = files.filter(path -> path.getFileName().toString().startsWith(".upload-")).toList();
            assertTrue(leftovers.isEmpty());
        }
    }

    @Test
    void openMissingObjectIsControlledNotFound() {
        LocalFileStorageProvider provider = new LocalFileStorageProvider(tempDir.resolve("root").toString());
        FileStorageException ex = assertThrows(FileStorageException.class,
                () -> provider.open("2026/12/missing.txt"));
        assertTrue(ex.isNotFound());
    }

    @Test
    void rejectsPathTraversalAndIllegalKeys() {
        LocalFileStorageProvider provider = new LocalFileStorageProvider(tempDir.resolve("root").toString());
        for (String bad : List.of("../evil.txt", "../../etc/passwd", "/etc/passwd", "a\\b.txt", "a/../../b.txt",
                "a/./b.txt", "", "   ", "a//b.txt")) {
            assertThrows(FileStorageException.class,
                    () -> provider.store(bad, new ByteArrayInputStream("x".getBytes(StandardCharsets.UTF_8)), 1, "text/plain"),
                    "key should be rejected: " + bad);
        }
        assertFalse(Files.exists(tempDir.resolve("evil.txt")));
    }

    @Test
    void storeDetectsSizeMismatchAndCleansTempFile() throws IOException {
        Path root = tempDir.resolve("root");
        LocalFileStorageProvider provider = new LocalFileStorageProvider(root.toString());
        assertThrows(FileStorageException.class,
                () -> provider.store("2026/12/a.txt", new ByteArrayInputStream("abc".getBytes(StandardCharsets.UTF_8)), 9, "text/plain"));
        assertFalse(Files.exists(root.resolve("2026/12/a.txt")));
        try (Stream<Path> files = Files.walk(root)) {
            assertTrue(files.noneMatch(path -> path.getFileName().toString().startsWith(".upload-")));
        }
    }

    @Test
    void rejectsRootInsideGitRepository() throws IOException {
        Path repo = tempDir.resolve("repo");
        Files.createDirectories(repo.resolve(".git"));
        Path nestedRoot = repo.resolve("uploads");
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> new LocalFileStorageProvider(nestedRoot.toString()));
        assertTrue(ex.getMessage().contains("Git 仓库"));
        assertFalse(Files.exists(nestedRoot));
    }

    @Test
    void rejectsMissingRootConfig() {
        assertThrows(IllegalStateException.class, () -> new LocalFileStorageProvider(" "));
        assertThrows(IllegalStateException.class, () -> new LocalFileStorageProvider(null));
    }

    @Test
    void providerNameIsLocal() {
        LocalFileStorageProvider provider = new LocalFileStorageProvider(tempDir.resolve("root").toString());
        assertNotNull(provider.root());
        assertTrue("LOCAL".equals(provider.providerName()));
    }

    @Test
    void factorySelectsLocalExplicitly() {
        FileStorageProperties properties = new FileStorageProperties();
        properties.setStorageType("local");
        FileStorageProperties.Local local = new FileStorageProperties.Local();
        local.setRoot(tempDir.resolve("factory-local").toString());
        properties.setLocal(local);

        FileStorageProvider provider = FileStorageProviders.create(properties, null);
        assertTrue(provider instanceof LocalFileStorageProvider);
    }

    private static final class TestBytes {
        static byte[] read(java.io.InputStream in) throws IOException {
            try (in) {
                return in.readAllBytes();
            }
        }
    }
}