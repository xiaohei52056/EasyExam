package com.easyexam.exam.mapper;

import org.apache.ibatis.annotations.Mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.exam.entity.Exam;

@Mapper
public interface ExamMapper extends BaseMapper<Exam> {
}
