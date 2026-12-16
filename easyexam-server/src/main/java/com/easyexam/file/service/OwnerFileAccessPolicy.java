package com.easyexam.file.service;

import org.springframework.stereotype.Component;

import com.easyexam.file.entity.FileObject;
import com.easyexam.security.LoginUser;

/**
 * 基础访问策略：仅上传者本人可读。教师没有隐式跨用户读取权限，避免越权访问学生附件。
 */
@Component
public class OwnerFileAccessPolicy implements FileAccessPolicy {

    @Override
    public boolean canRead(FileObject file, LoginUser user) {
        return file != null && user != null && user.id() != null && user.id().equals(file.getUploaderId());
    }
}