package com.easyexam.paper.mapper;

import org.apache.ibatis.annotations.Mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.paper.entity.PaperQuestion;

@Mapper
public interface PaperQuestionMapper extends BaseMapper<PaperQuestion> {
}
