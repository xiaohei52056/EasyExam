package com.easyexam.student.mapper;

import org.apache.ibatis.annotations.Mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.student.entity.ExamRecord;

@Mapper
public interface ExamRecordMapper extends BaseMapper<ExamRecord> {
}
