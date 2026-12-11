package com.easyexam.user.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import com.easyexam.common.BusinessException;
import com.easyexam.security.JwtService;
import com.easyexam.user.dto.LoginRequest;
import com.easyexam.user.dto.LoginResponse;
import com.easyexam.user.entity.SysUser;
import com.easyexam.user.mapper.SysUserMapper;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private SysUserMapper sysUserMapper;

    @Mock
    private JwtService jwtService;

    private AuthService authService;
    private SysUser teacher;

    @BeforeEach
    void setUp() {
        authService = new AuthService(sysUserMapper, new BCryptPasswordEncoder(), jwtService);
        teacher = new SysUser();
        teacher.setId(1L);
        teacher.setUsername("teacher01");
        teacher.setPassword(new BCryptPasswordEncoder().encode("correct-password"));
        teacher.setRealName("张老师");
        teacher.setRole("TEACHER");
        teacher.setStatus(1);
    }

    @Test
    void correctPasswordReturnsToken() {
        when(sysUserMapper.selectOne(any())).thenReturn(teacher);
        when(jwtService.generateToken(any())).thenReturn("signed-token");
        when(jwtService.getExpireSeconds()).thenReturn(7200L);

        LoginResponse response = authService.login(new LoginRequest("teacher01", "correct-password"));

        assertEquals("signed-token", response.token());
        assertEquals("teacher01", response.user().username());
        assertEquals(7200L, response.expiresIn());
    }

    @Test
    void wrongPasswordIsRejectedWith401() {
        when(sysUserMapper.selectOne(any())).thenReturn(teacher);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> authService.login(new LoginRequest("teacher01", "wrong-password")));

        assertEquals(401, ex.getCode());
    }

    @Test
    void disabledUserIsRejectedWith403() {
        teacher.setStatus(0);
        when(sysUserMapper.selectOne(any())).thenReturn(teacher);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> authService.login(new LoginRequest("teacher01", "correct-password")));

        assertEquals(403, ex.getCode());
    }

    @Test
    void unknownUserIsRejectedWith401() {
        when(sysUserMapper.selectOne(any())).thenReturn(null);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> authService.login(new LoginRequest("nobody", "whatever")));

        assertEquals(401, ex.getCode());
    }
}
