package com.easyexam.file.config;

import java.util.ArrayList;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;

/**
 * 文件存储配置。生产环境通过环境变量注入，不把密钥写入仓库。
 */
@Component
@ConfigurationProperties(prefix = "easyexam.file")
public class FileStorageProperties {

    /** 存储提供者：local | cloudbase。生产环境只能显式选择，适配器不会自动回退。 */
    private String storageType = "local";

    /** 全局硬上限，同时受各文件类别上限约束。 */
    private DataSize maxSize = DataSize.ofMegabytes(20);

    /** 允许的扩展名白名单（小写、不带点）。 */
    private List<String> allowedTypes = new ArrayList<>(List.of(
            "jpg", "jpeg", "png", "webp",
            "mp3", "m4a", "aac",
            "mp4", "mov",
            "pdf", "doc", "docx", "txt", "zip"
    ));

    private Local local = new Local();

    private CloudBase cloudbase = new CloudBase();

    public String getStorageType() {
        return storageType;
    }

    public void setStorageType(String storageType) {
        this.storageType = storageType;
    }

    public DataSize getMaxSize() {
        return maxSize;
    }

    public void setMaxSize(DataSize maxSize) {
        this.maxSize = maxSize;
    }

    public List<String> getAllowedTypes() {
        return allowedTypes;
    }

    public void setAllowedTypes(List<String> allowedTypes) {
        this.allowedTypes = allowedTypes;
    }

    public Local getLocal() {
        return local;
    }

    public void setLocal(Local local) {
        this.local = local;
    }

    public CloudBase getCloudbase() {
        return cloudbase;
    }

    public void setCloudbase(CloudBase cloudbase) {
        this.cloudbase = cloudbase;
    }

    public static class Local {
        /** 本地存储根目录，禁止位于 Git 仓库内。 */
        private String root;

        public String getRoot() {
            return root;
        }

        public void setRoot(String root) {
            this.root = root;
        }
    }

    public static class CloudBase {
        private String envId;
        private String bucket;
        private String region;
        private String secretId;
        private String secretKey;
        private String endpoint;

        public String getEnvId() {
            return envId;
        }

        public void setEnvId(String envId) {
            this.envId = envId;
        }

        public String getBucket() {
            return bucket;
        }

        public void setBucket(String bucket) {
            this.bucket = bucket;
        }

        public String getRegion() {
            return region;
        }

        public void setRegion(String region) {
            this.region = region;
        }

        public String getSecretId() {
            return secretId;
        }

        public void setSecretId(String secretId) {
            this.secretId = secretId;
        }

        public String getSecretKey() {
            return secretKey;
        }

        public void setSecretKey(String secretKey) {
            this.secretKey = secretKey;
        }

        public String getEndpoint() {
            return endpoint;
        }

        public void setEndpoint(String endpoint) {
            this.endpoint = endpoint;
        }
    }
}