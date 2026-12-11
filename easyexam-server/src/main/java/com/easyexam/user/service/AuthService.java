package com.easyexam.user.service;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.easyexam.common.BusinessException;
import com.easyexam.security.JwtService;
import com.easyexam.security.LoginUser;
import com.easyexam.security.SecurityUtils;
import com.easyexam.user.dto.LoginRequest;
import com.easyexam.user.dto.LoginResponse;
import com.easyexam.user.dto.UserInfo;
import com.easyexam.user.entity.SysUser;
import com.easyexam.user.mapper.SysUserMapper;

@Service
public class AuthService {

    private final SysUserMapper sysUserMapper;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthService(SysUserMapper sysUserMapper, PasswordEncoder passwordEncoder, JwtService jwtService) {
        this.sysUserMapper = sysUserMapper;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        SysUser user = sysUserMapper.selectOne(Wrappers.<SysUser>lambdaQuery()
                .eq(SysUser::getUsername, request.username().trim())
                .last("LIMIT 1"));

        if (user == null || !passwordEncoder.matches(request.password(), user.getPassword())) {
            throw new BusinessException(401, "用户名或密码错误");
        }
        if (user.getStatus() == null || user.getStatus() != 1) {
            throw new BusinessException(403, "账号已被禁用");
        }
        if (!"TEACHER".equals(user.getRole()) && !"STUDENT".equals(user.getRole())) {
            throw new BusinessException(403, "账号角色无效");
        }

        LoginUser loginUser = LoginUser.from(user);
        String token = jwtService.generateToken(loginUser);
        return new LoginResponse(token, "Bearer", jwtService.getExpireSeconds(), UserInfo.from(user));
    }

    @Transactional(readOnly = true)
    public UserInfo currentUser() {
        return UserInfo.from(SecurityUtils.currentUser());
    }
}
