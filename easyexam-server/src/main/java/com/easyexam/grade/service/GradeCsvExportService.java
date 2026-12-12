package com.easyexam.grade.service;

import java.io.BufferedWriter;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.exam.dto.PaperSnapshotItem;
import com.easyexam.exam.entity.Exam;
import com.easyexam.grade.dto.ExamRecordView;
import com.easyexam.student.entity.ExamRecord;
import com.easyexam.student.mapper.ExamRecordMapper;
import com.easyexam.user.entity.SysUser;

import jakarta.servlet.http.HttpServletResponse;

/**
 * 教师成绩 CSV 导出。
 *
 * <p>复用成绩列表的筛选与排序条件，按固定批次读取，避免一次性加载全部考试记录。
 * 导出只包含成绩汇总，不包含标准答案、解析或学生逐题作答。</p>
 */
@Service
public class GradeCsvExportService {

    private static final int BATCH_SIZE = 500;

    private final GradeService gradeService;
    private final ExamRecordMapper examRecordMapper;

    public GradeCsvExportService(GradeService gradeService, ExamRecordMapper examRecordMapper) {
        this.gradeService = gradeService;
        this.examRecordMapper = examRecordMapper;
    }

    public void export(Long examId, String keyword, String status, BigDecimal minScore, BigDecimal maxScore,
            String sortBy, String order, HttpServletResponse response) throws IOException {
        Exam exam = gradeService.requireOwnedExam(examId);
        LambdaQueryWrapper<ExamRecord> query = gradeService.buildRecordQuery(
                examId, keyword, status, minScore, maxScore, sortBy, order);

        String fileName = GradeCsvWriter.buildFileName(exam.getTitle());
        response.setContentType("text/csv;charset=UTF-8");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Content-Disposition", GradeCsvWriter.contentDisposition(fileName));
        response.setHeader("X-Content-Type-Options", "nosniff");

        BufferedWriter writer = GradeCsvWriter.open(response.getOutputStream());
        GradeCsvWriter.writeHeader(writer);
        if (query == null) {
            writer.flush();
            return;
        }

        Map<String, BigDecimal> paperTotalCache = new HashMap<>();
        long current = 1;
        while (true) {
            Page<ExamRecord> result = examRecordMapper.selectPage(
                    new Page<>(current, BATCH_SIZE, false), query);
            List<ExamRecord> records = result.getRecords();
            if (records.isEmpty()) {
                break;
            }
            Map<Long, SysUser> students = gradeService.loadStudents(records);
            for (ExamRecord record : records) {
                BigDecimal paperTotal = paperTotalCache.computeIfAbsent(
                        record.getPaperSnapshot() == null ? "" : record.getPaperSnapshot(),
                        key -> resolvePaperTotal(exam, record));
                ExamRecordView view = gradeService.toView(exam, record, students.get(record.getStudentId()));
                GradeCsvWriter.writeRecord(writer, view, paperTotal);
            }
            if (records.size() < BATCH_SIZE) {
                break;
            }
            current++;
        }
        writer.flush();
    }

    private BigDecimal resolvePaperTotal(Exam exam, ExamRecord record) {
        BigDecimal total = sumScore(gradeService.parseSnapshot(record.getPaperSnapshot()));
        if (total.signum() == 0) {
            total = sumScore(gradeService.parseSnapshot(exam.getPaperSnapshot()));
        }
        return total;
    }

    private BigDecimal sumScore(List<PaperSnapshotItem> snapshot) {
        return snapshot.stream()
                .map(PaperSnapshotItem::score)
                .filter(score -> score != null)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
