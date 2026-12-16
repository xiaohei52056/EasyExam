package com.easyexam.file.storage;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.easyexam.file.config.FileStorageProperties;
import com.easyexam.file.config.FileStorageProviders;

class CloudBaseFileStorageProviderTest {

    @TempDir
    Path tempDir;

    @Test
    void delegatesOperationsToInjectedCloudClient() throws IOException {
        FakeCloudClient client = new FakeCloudClient();
        CloudBaseFileStorageProvider provider = new CloudBaseFileStorageProvider(fullConfig(), client);
        byte[] bytes = "cloud body".getBytes(StandardCharsets.UTF_8);
        String key = "2026/12/a.txt";

        provider.store(key, new ByteArrayInputStream(bytes), bytes.length, "text/plain");
        assertTrue(provider.exists(key));
        assertArrayEquals(bytes, client.lastPut.bytes);
        assertTrue("bucket-1".equals(client.lastPut.bucket));
        assertTrue("text/plain".equals(client.lastPut.contentType));
        assertArrayEquals(bytes, read(provider.open(key)));
        assertTrue(provider.delete(key));
        assertFalse(provider.exists(key));
    }

    @Test
    void providerNameIsCloudBase() {
        CloudBaseFileStorageProvider provider = new CloudBaseFileStorageProvider(fullConfig(), new FakeCloudClient());
        assertTrue("CLOUDBASE".equals(provider.providerName()));
    }

    @Test
    void missingCredentialsFailFastAndNeverFallbackToLocal() {
        FileStorageProperties properties = new FileStorageProperties();
        properties.setStorageType("cloudbase");
        FileStorageProperties.Local local = new FileStorageProperties.Local();
        Path localRoot = tempDir.resolve("must-not-be-created");
        local.setRoot(localRoot.toString());
        properties.setLocal(local);
        FileStorageProperties.CloudBase cloud = new FileStorageProperties.CloudBase();
        cloud.setEnvId("env-1");
        cloud.setBucket("bucket-1");
        cloud.setRegion("");
        cloud.setSecretId("id");
        cloud.setSecretKey("key");
        properties.setCloudbase(cloud);

        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> FileStorageProviders.create(properties, null));
        assertTrue(ex.getMessage().contains("cloudbase.region"));
        assertFalse(Files.exists(localRoot));
    }

    @Test
    void cloudBaseWithoutRealClientIsUnavailableAndNeverFallsBack() {
        FileStorageProperties properties = new FileStorageProperties();
        properties.setStorageType("CLOUDBASE");
        properties.setCloudbase(fullConfig());
        FileStorageProvider provider = FileStorageProviders.create(properties, null);
        assertInstanceOf(CloudBaseFileStorageProvider.class, provider);
        FileStorageException ex = assertThrows(FileStorageException.class,
                () -> provider.store("2026/12/a.txt", new ByteArrayInputStream(new byte[]{1}), 1, "text/plain"));
        assertInstanceOf(FileStorageUnavailableException.class, ex);
    }

    @Test
    void unknownStorageTypeFailsStartup() {
        FileStorageProperties properties = new FileStorageProperties();
        properties.setStorageType("s3");
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> FileStorageProviders.create(properties, null));
        assertTrue(ex.getMessage().contains("不支持"));
    }

    @Test
    void unavailableClientThrowsForAllOperations() {
        UnavailableCloudStorageClient client = new UnavailableCloudStorageClient();
        assertThrows(FileStorageUnavailableException.class,
                () -> client.putObject("b", "k", new ByteArrayInputStream(new byte[]{1}), 1, "text/plain"));
        assertThrows(FileStorageUnavailableException.class, () -> client.getObject("b", "k"));
        assertThrows(FileStorageUnavailableException.class, () -> client.deleteObject("b", "k"));
        assertThrows(FileStorageUnavailableException.class, () -> client.objectExists("b", "k"));
    }

    private static FileStorageProperties.CloudBase fullConfig() {
        FileStorageProperties.CloudBase cloud = new FileStorageProperties.CloudBase();
        cloud.setEnvId("env-1");
        cloud.setBucket("bucket-1");
        cloud.setRegion("ap-shanghai");
        cloud.setSecretId("secret-id");
        cloud.setSecretKey("secret-key");
        cloud.setEndpoint("https://example.invalid");
        return cloud;
    }

    private static byte[] read(InputStream in) throws IOException {
        try (in) {
            return in.readAllBytes();
        }
    }

    private static final class FakeCloudClient implements CloudStorageClient {
        private final Map<String, byte[]> objects = new HashMap<>();
        private PutRecord lastPut;

        @Override
        public void putObject(String bucket, String objectKey, InputStream content, long sizeBytes, String contentType) {
            try {
                byte[] bytes = content.readAllBytes();
                objects.put(bucket + "/" + objectKey, bytes);
                lastPut = new PutRecord(bucket, objectKey, contentType, bytes);
            } catch (IOException ex) {
                throw new FileStorageException("fake put failed", ex);
            }
        }

        @Override
        public InputStream getObject(String bucket, String objectKey) {
            byte[] bytes = objects.get(bucket + "/" + objectKey);
            if (bytes == null) {
                throw FileStorageException.notFound("missing");
            }
            return new ByteArrayInputStream(bytes);
        }

        @Override
        public boolean deleteObject(String bucket, String objectKey) {
            return objects.remove(bucket + "/" + objectKey) != null;
        }

        @Override
        public boolean objectExists(String bucket, String objectKey) {
            return objects.containsKey(bucket + "/" + objectKey);
        }
    }

    private record PutRecord(String bucket, String objectKey, String contentType, byte[] bytes) {
    }
}