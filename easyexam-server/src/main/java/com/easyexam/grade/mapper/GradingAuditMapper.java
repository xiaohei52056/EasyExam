package com.easyexam.grade.mapper;

import org.apache.ibatis.annotations.Mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.grade.entity.GradingAudit;

@Mapper
public interface GradingAuditMapper extends BaseMapper<GradingAudit> {
}