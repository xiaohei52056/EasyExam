package com.easyexam.controller;

import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;

import com.easyexam.common.ApiResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/health")
public class HealthController {

    private final JdbcTemplate jdbcTemplate;

    @Value("${spring.application.name:easyexam-server}")
    private String appName;

    @Value("${app.version:0.1.0}")
    private String appVersion;

    public HealthController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping
    public ApiResponse<Map<String, Object>> health() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("app", appName);
        data.put("status", "UP");
        data.put("version", appVersion);
        data.put("time", OffsetDateTime.now(ZoneId.of("Asia/Shanghai")).toString());
        return ApiResponse.ok(data);
    }

    @GetMapping("/db")
    public ApiResponse<Map<String, Object>> databaseHealth() {
        Map<String, Object> data = jdbcTemplate.queryForMap(
                "SELECT DATABASE() AS db, VERSION() AS version, CURRENT_USER() AS current_user_name"
        );
        data.put("status", "UP");
        return ApiResponse.ok(data);
    }
}
