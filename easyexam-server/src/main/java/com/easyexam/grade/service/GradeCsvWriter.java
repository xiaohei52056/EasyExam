package com.easyexam.grade.service;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

import com.easyexam.grade.dto.ExamRecordView;

/**
 * 教师成绩 CSV 写出器。
 *
 * <p>只写出成绩汇总字段，不接触题目、标准答案、解析或学生逐题作答。
 * 文本字段做公式注入防护；分数、题数等可信数值保持原始数值格式。</p>
 */
public final class GradeCsvWriter {

    public static final String HEADER =
            "考试名称,学生姓名,学生成绩,试卷总分,正确题数,错误题数,未答题数,考试状态,开始时间,交卷时间";

    private static final DateTimeFormatter DATE_TIME_FORMATTER =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final DateTimeFormatter FILE_TIME_FORMATTER =
            DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss");

    private GradeCsvWriter() {
    }

    public static BufferedWriter open(OutputStream outputStream) throws IOException {
        BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(outputStream, StandardCharsets.UTF_8));
        writer.write('\uFEFF');
        return writer;
    }

    public static void writeHeader(BufferedWriter writer) throws IOException {
        writer.write(HEADER);
        writer.write("\r\n");
    }

    public static void writeRecord(BufferedWriter writer, ExamRecordView record, BigDecimal paperTotalScore)
            throws IOException {
        String score = "IN_PROGRESS".equals(record.status()) ? "" : number(record.totalScore());
        String[] fields = {
                text(record.examTitle()),
                text(record.studentName()),
                score,
                number(paperTotalScore),
                number(record.correctCount()),
                number(record.wrongCount()),
                number(record.unansweredCount()),
                statusLabel(record.status()),
                dateTime(record.startTime()),
                dateTime(record.submitTime())
        };
        writer.write(String.join(",", fields));
        writer.write("\r\n");
    }

    public static String buildFileName(String examTitle) {
        String cleaned = examTitle == null ? "" : examTitle;
        cleaned = cleaned.replaceAll("[<>:\"/\\\\|?*\\p{Cntrl}]", "_")
                .replaceAll("\\s+", " ")
                .trim();
        while (cleaned.endsWith(".") || cleaned.endsWith(" ")) {
            cleaned = cleaned.substring(0, cleaned.length() - 1).trim();
        }
        if (cleaned.isEmpty()) {
            cleaned = "未命名考试";
        }
        if (cleaned.length() > 60) {
            cleaned = cleaned.substring(0, 60).trim();
        }
        return "考试成绩_" + cleaned + "_" + LocalDateTime.now().format(FILE_TIME_FORMATTER) + ".csv";
    }

    public static String contentDisposition(String fileName) {
        String encoded = URLEncoder.encode(fileName, StandardCharsets.UTF_8).replace("+", "%20");
        String fallback = "exam-scores-" + LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE) + ".csv";
        return "attachment; filename=\"" + fallback + "\"; filename*=UTF-8''" + encoded;
    }

    private static String text(String value) {
        String safe = value == null ? "" : value;
        String leadingTrimmed = safe.stripLeading();
        if (!leadingTrimmed.isEmpty() && isFormulaPrefix(leadingTrimmed.charAt(0))) {
            safe = "'" + safe;
        }
        return quote(safe);
    }

    private static boolean isFormulaPrefix(char value) {
        return value == '=' || value == '+' || value == '-' || value == '@'
                || value == '\t' || value == '\r' || value == '\n';
    }

    private static String quote(String value) {
        if (value.indexOf(',') >= 0 || value.indexOf('"') >= 0
                || value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) {
            return "\"" + value.replace("\"", "\"\"") + "\"";
        }
        return value;
    }

    private static String number(BigDecimal value) {
        if (value == null) {
            return "";
        }
        return value.stripTrailingZeros().toPlainString();
    }

    private static String number(Integer value) {
        return value == null ? "" : String.valueOf(value);
    }

    private static String dateTime(LocalDateTime value) {
        return value == null ? "" : value.format(DATE_TIME_FORMATTER);
    }

    private static String statusLabel(String status) {
        if (status == null) {
            return "";
        }
        return switch (status) {
            case "SUBMITTED" -> "已交卷";
            case "TIMEOUT_SUBMITTED" -> "超时交卷";
            case "IN_PROGRESS" -> "进行中";
            default -> status;
        };
    }
}
