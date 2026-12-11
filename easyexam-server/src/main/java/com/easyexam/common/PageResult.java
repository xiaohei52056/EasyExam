package com.easyexam.common;

import java.util.List;

/**
 * 统一分页响应。
 */
public record PageResult<T>(long page, long size, long total, List<T> records) {
}
