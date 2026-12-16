package com.easyexam.file.service;

import java.io.InputStream;

import com.easyexam.file.entity.FileObject;

public record FileDownload(FileObject file, InputStream content) {
}