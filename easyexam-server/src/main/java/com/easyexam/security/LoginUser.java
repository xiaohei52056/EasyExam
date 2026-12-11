package com.easyexam.security;

import com.easyexam.user.entity.SysUser;

/**
 * 放入 Spring Security 上下文的当前用户信息。
 */
public record LoginUser(Long id, String username, String realName, String role) {

    public static LoginUser from(SysUser user) {
        return new LoginUser(user.getId(), user.getUsername(), user.getRealName(), user.getRole());
    }
}
