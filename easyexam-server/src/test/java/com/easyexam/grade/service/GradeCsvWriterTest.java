package com.easyexam.grade.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.BufferedWriter;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;

import org.junit.jupiter.api.Test;

import com.easyexam.grade.dto.ExamRecordView;

class GradeCsvWriterTest {

    @Test
    void writesUtf8BomAndHeaderWithCrlf() throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        BufferedWriter writer = GradeCsvWriter.open(output);
        GradeCsvWriter.writeHeader(writer);
        writer.flush();

        byte[] bytes = output.toByteArray();
        assertEquals((byte) 0xEF, bytes[0]);
        assertEquals((byte) 0xBB, bytes[1]);
        assertEquals((byte) 0xBF, bytes[2]);
        assertEquals(GradeCsvWriter.HEADER + "\r\n",
                new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8));
    }

    @Test
    void escapesCommasQuotesAndFormulaPrefix() throws Exception {
        ExamRecordView record = new ExamRecordView(
                1L, 2L, "考试, \"A\"", 3L, "=SUM(1,1)", "student01",
                "TIMEOUT_SUBMITTED", LocalDateTime.of(2026, 12, 12, 10, 0, 0),
                LocalDateTime.of(2026, 12, 12, 11, 0, 0), LocalDateTime.of(2026, 12, 12, 11, 0, 0),
                new BigDecimal("80.50"), new BigDecimal("80.50"), 3, 1, 1, 5);

        String line = writeRecord(record, new BigDecimal("100.00"));

        assertEquals("\"考试, \"\"A\"\"\",\"'=SUM(1,1)\",80.5,100,3,1,1,超时交卷,"
                + "2026-12-12 10:00:00,2026-12-12 11:00:00\r\n", line);
    }

    @Test
    void inProgressScoreStaysEmptyAndStatusIsReadable() throws Exception {
        ExamRecordView record = new ExamRecordView(
                1L, 2L, "进行中考试", 3L, "李同学", "student01",
                "IN_PROGRESS", LocalDateTime.of(2026, 12, 12, 10, 0, 0),
                LocalDateTime.of(2026, 12, 12, 11, 0, 0), null,
                BigDecimal.ZERO, BigDecimal.ZERO, 0, 0, 0, 5);

        String[] fields = writeRecord(record, new BigDecimal("100")).stripTrailing().split(",", -1);

        assertEquals("", fields[2]);
        assertEquals("进行中", fields[7]);
        assertEquals("", fields[9]);
    }

    @Test
    void escapesFormulaPrefixAfterLeadingWhitespace() throws Exception {
        String[] dangerous = {
                "=SUM(1,1)",
                "+SUM(1,1)",
                "-1+2",
                "@SUM(1,1)",
                " =SUM(1,1)",
                "\t=SUM(1,1)",
                "\n=SUM(1,1)"
        };
        for (String value : dangerous) {
            String line = writeRecord(recordWithStudentName(value), new BigDecimal("100"));
            assertTrue(line.contains("'" + value), "未防护: " + value);
        }

        String line = writeRecord(recordWithStudentName("李同学"), new BigDecimal("100"));
        String[] fields = line.stripTrailing().split(",", -1);
        assertEquals("80.5", fields[2]);
    }

    @Test
    void fileNamesRemoveIllegalCharactersAndEncodeChinese() {
        String fileName = GradeCsvWriter.buildFileName("考试:2026/12/12?* 测试");

        assertTrue(fileName.startsWith("考试成绩_"));
        assertTrue(fileName.endsWith(".csv"));
        assertFalse(fileName.contains(":"));
        assertFalse(fileName.contains("/"));
        assertFalse(fileName.contains("?"));
        assertFalse(fileName.contains("*"));

        String disposition = GradeCsvWriter.contentDisposition(fileName);
        assertTrue(disposition.startsWith("attachment; filename=\"exam-scores-"));
        assertTrue(disposition.contains("filename*=UTF-8''"));
        assertTrue(disposition.contains("%E8%80%83%E8%AF%95"));
    }

    private ExamRecordView recordWithStudentName(String studentName) {
        return new ExamRecordView(
                1L, 2L, "安全测试考试", 3L, studentName, "student01",
                "SUBMITTED", LocalDateTime.of(2026, 12, 12, 10, 0, 0),
                LocalDateTime.of(2026, 12, 12, 11, 0, 0), LocalDateTime.of(2026, 12, 12, 11, 0, 0),
                new BigDecimal("80.50"), new BigDecimal("80.50"), 3, 1, 1, 5);
    }

    private String writeRecord(ExamRecordView record, BigDecimal paperTotal) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        BufferedWriter writer = GradeCsvWriter.open(output);
        GradeCsvWriter.writeRecord(writer, record, paperTotal);
        writer.flush();
        return new String(output.toByteArray(), 3, output.size() - 3, StandardCharsets.UTF_8);
    }
}
