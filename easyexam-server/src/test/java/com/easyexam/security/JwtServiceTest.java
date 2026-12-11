package com.easyexam.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Duration;

import org.junit.jupiter.api.Test;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;

class JwtServiceTest {

    private static final String SECRET = "easyexam-test-secret-0123456789-abcdef-0123456789";

    private final JwtService jwtService = new JwtService(SECRET, 120);
    private final LoginUser user = new LoginUser(1L, "teacher01", "张老师", "TEACHER");

    @Test
    void generatesAndParsesToken() {
        String token = jwtService.generateToken(user);

        Claims claims = jwtService.parse(token);

        assertEquals("1", claims.getSubject());
        assertEquals("teacher01", claims.get("username", String.class));
        assertEquals("TEACHER", claims.get("role", String.class));
    }

    @Test
    void expiredTokenIsRejected() {
        String token = jwtService.generateToken(user, Duration.ofSeconds(-1));

        assertThrows(ExpiredJwtException.class, () -> jwtService.parse(token));
    }

    @Test
    void shortSecretIsRejected() {
        assertThrows(IllegalStateException.class, () -> new JwtService("too-short", 120));
    }
}
