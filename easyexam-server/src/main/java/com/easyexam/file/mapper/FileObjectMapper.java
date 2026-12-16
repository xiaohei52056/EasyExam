package com.easyexam.file.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.file.entity.FileObject;

@Mapper
public interface FileObjectMapper extends BaseMapper<FileObject> {

    @Select("SELECT * FROM file_object WHERE file_key = #{fileKey} LIMIT 1 FOR UPDATE")
    FileObject selectByFileKeyForUpdate(@Param("fileKey") String fileKey);
}