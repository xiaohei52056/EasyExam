package com.easyexam.common;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ApiResponseTest {

    @Test
    void okResponseUsesZeroCode() {
        ApiResponse<String> response = ApiResponse.ok("hello");
        assertThat(response.code()).isZero();
        assertThat(response.message()).isEqualTo("OK");
        assertThat(response.data()).isEqualTo("hello");
    }

    @Test
    void errorResponseCarriesMessage() {
        ApiResponse<Void> response = ApiResponse.error(500, "服务器内部错误");
        assertThat(response.code()).isEqualTo(500);
        assertThat(response.message()).isEqualTo("服务器内部错误");
        assertThat(response.data()).isNull();
    }
}
