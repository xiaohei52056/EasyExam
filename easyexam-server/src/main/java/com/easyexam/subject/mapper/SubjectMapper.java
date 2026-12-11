package com.easyexam.subject.mapper;

import org.apache.ibatis.annotations.Mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.subject.entity.Subject;

@Mapper
public interface SubjectMapper extends BaseMapper<Subject> {
}
