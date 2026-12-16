package com.easyexam.file.config;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.easyexam.file.storage.CloudStorageClient;
import com.easyexam.file.storage.FileStorageProvider;

@Configuration
public class FileStorageConfiguration {

    @Bean
    public FileStorageProvider fileStorageProvider(FileStorageProperties properties,
                                                   ObjectProvider<CloudStorageClient> cloudStorageClient) {
        return FileStorageProviders.create(properties, cloudStorageClient.getIfAvailable());
    }
}