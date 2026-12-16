package com.easyexam.file.service;

import com.easyexam.file.entity.FileObject;
import com.easyexam.security.LoginUser;

/**
 * 文件访问策略扩展点。第一版只允许上传者本人访问；后续答题附件绑定可在此扩展授权关系。
 */
public interface FileAccessPolicy {

    boolean canRead(FileObject file, LoginUser user);
}