package com.easyexam.question.mapper;

import org.apache.ibatis.annotations.Mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.question.entity.Question;

@Mapper
public interface QuestionMapper extends BaseMapper<Question> {
}
