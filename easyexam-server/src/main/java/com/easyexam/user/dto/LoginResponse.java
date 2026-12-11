package com.easyexam.user.dto;

public record LoginResponse(String token, String tokenType, long expiresIn, UserInfo user) {
}
