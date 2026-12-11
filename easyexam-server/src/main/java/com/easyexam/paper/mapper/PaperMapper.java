package com.easyexam.paper.mapper;

import org.apache.ibatis.annotations.Mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.paper.entity.Paper;

@Mapper
public interface PaperMapper extends BaseMapper<Paper> {
}
