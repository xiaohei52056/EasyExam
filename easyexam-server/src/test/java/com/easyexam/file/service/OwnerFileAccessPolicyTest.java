package com.easyexam.file.service;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

import com.easyexam.file.entity.FileObject;
import com.easyexam.security.LoginUser;

class OwnerFileAccessPolicyTest {

    private final OwnerFileAccessPolicy policy = new OwnerFileAccessPolicy();

    @Test
    void allowsOnlyUploaderIncludingWhenRoleIsTeacher() {
        FileObject file = new FileObject();
        file.setUploaderId(2L);

        LoginUser student = new LoginUser(2L, "student01", "学生一", "STUDENT");
        LoginUser otherStudent = new LoginUser(3L, "student02", "学生二", "STUDENT");
        LoginUser teacher = new LoginUser(1L, "teacher01", "教师一", "TEACHER");

        assertTrue(policy.canRead(file, student));
        assertFalse(policy.canRead(file, otherStudent));
        assertFalse(policy.canRead(file, teacher));
        assertFalse(policy.canRead(file, null));
        assertFalse(policy.canRead(null, student));
        file.setUploaderId(null);
        assertFalse(policy.canRead(file, student));
    }
}