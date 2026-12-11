package com.easyexam.subject.service;

import java.util.List;
import java.util.Locale;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.easyexam.common.BusinessException;
import com.easyexam.common.PageResult;
import com.easyexam.security.SecurityUtils;
import com.easyexam.subject.dto.SubjectRequest;
import com.easyexam.subject.dto.SubjectView;
import com.easyexam.subject.entity.Subject;
import com.easyexam.subject.mapper.SubjectMapper;

@Service
public class SubjectService {

    private final SubjectMapper subjectMapper;
    private final JdbcTemplate jdbcTemplate;

    public SubjectService(SubjectMapper subjectMapper, JdbcTemplate jdbcTemplate) {
        this.subjectMapper = subjectMapper;
        this.jdbcTemplate = jdbcTemplate;
    }

    @Transactional(readOnly = true)
    public PageResult<SubjectView> list(int page, int size, String keyword, Integer status) {
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 100);
        if (status != null && status != 0 && status != 1) {
            throw new BusinessException(400, "课程状态只能是 0 或 1");
        }

        var query = Wrappers.<Subject>lambdaQuery()
                .eq(Subject::getTeacherId, SecurityUtils.currentUserId());
        if (StringUtils.hasText(keyword)) {
            String value = keyword.trim();
            query.and(w -> w.like(Subject::getName, value).or().like(Subject::getCode, value));
        }
        if (status != null) {
            query.eq(Subject::getStatus, status);
        }
        query.orderByDesc(Subject::getCreatedAt);

        Page<Subject> result = subjectMapper.selectPage(new Page<>(safePage, safeSize), query);
        List<SubjectView> records = result.getRecords().stream().map(SubjectView::from).toList();
        return new PageResult<>(result.getCurrent(), result.getSize(), result.getTotal(), records);
    }

    @Transactional(readOnly = true)
    public SubjectView detail(Long id) {
        return SubjectView.from(getOwned(id));
    }

    @Transactional
    public SubjectView create(SubjectRequest request) {
        String code = normalizeCode(request.code());
        ensureCodeAvailable(code, null);

        Subject subject = new Subject();
        subject.setName(request.name().trim());
        subject.setCode(code);
        subject.setDescription(defaultString(request.description()));
        subject.setTeacherId(SecurityUtils.currentUserId());
        subject.setStatus(request.status() == null ? 1 : request.status());
        subjectMapper.insert(subject);
        return SubjectView.from(subjectMapper.selectById(subject.getId()));
    }

    @Transactional
    public SubjectView update(Long id, SubjectRequest request) {
        Subject subject = getOwned(id);
        String code = normalizeCode(request.code());
        ensureCodeAvailable(code, id);

        subject.setName(request.name().trim());
        subject.setCode(code);
        subject.setDescription(defaultString(request.description()));
        if (request.status() != null) {
            subject.setStatus(request.status());
        }
        subjectMapper.updateById(subject);
        return SubjectView.from(subjectMapper.selectById(id));
    }

    @Transactional
    public void delete(Long id) {
        getOwned(id);
        Integer references = jdbcTemplate.queryForObject("""
                SELECT
                  (SELECT COUNT(*) FROM question WHERE subject_id = ? AND deleted = 0) +
                  (SELECT COUNT(*) FROM paper WHERE subject_id = ? AND deleted = 0) +
                  (SELECT COUNT(*) FROM exam WHERE subject_id = ? AND deleted = 0)
                """, Integer.class, id, id, id);
        if (references != null && references > 0) {
            throw new BusinessException(409, "课程下存在题目、试卷或考试，不能删除，请改为停用");
        }
        subjectMapper.deleteById(id);
    }

    public Subject getOwned(Long id) {
        Subject subject = subjectMapper.selectById(id);
        if (subject == null || !SecurityUtils.currentUserId().equals(subject.getTeacherId())) {
            throw new BusinessException(404, "课程不存在");
        }
        return subject;
    }

    private void ensureCodeAvailable(String code, Long excludeId) {
        var query = Wrappers.<Subject>lambdaQuery().eq(Subject::getCode, code);
        if (excludeId != null) {
            query.ne(Subject::getId, excludeId);
        }
        if (subjectMapper.selectCount(query) > 0) {
            throw new BusinessException(409, "课程编码已存在");
        }
    }

    private String normalizeCode(String code) {
        return code.trim().toUpperCase(Locale.ROOT);
    }

    private String defaultString(String value) {
        return value == null ? "" : value.trim();
    }
}
