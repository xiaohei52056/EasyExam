package com.easyexam.question.domain;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * 校验并归一化后的题型配置。config 是可直接落库/回显的 JSON 对象，answerSummary 用于兼容旧 answer 列。
 */
public record ValidatedAnswerConfig(
        JsonNode config,
        String answerSummary
) {
}