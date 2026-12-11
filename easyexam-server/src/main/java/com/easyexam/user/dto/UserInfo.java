package com.easyexam.user.dto;

import com.easyexam.security.LoginUser;
import com.easyexam.user.entity.SysUser;

public record UserInfo(Long id, String username, String realName, String role) {

    public static UserInfo from(LoginUser user) {
        return new UserInfo(user.id(), user.username(), user.realName(), user.role());
    }

    public static UserInfo from(SysUser user) {
        return new UserInfo(user.getId(), user.getUsername(), user.getRealName(), user.getRole());
    }
}
