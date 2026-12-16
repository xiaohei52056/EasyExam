package com.easyexam.file.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.file.entity.AnswerAttachment;

@Mapper
public interface AnswerAttachmentMapper extends BaseMapper<AnswerAttachment> {

    @Select("SELECT COALESCE(SUM(f.size_bytes), 0) FROM answer_attachment a "
            + "JOIN file_object f ON f.id = a.file_id "
            + "WHERE a.exam_record_id = #{examRecordId} AND a.answer_record_id <> #{excludeAnswerRecordId}")
    Long sumBoundBytesForExamRecordExcludingAnswer(@Param("examRecordId") Long examRecordId,
            @Param("excludeAnswerRecordId") Long excludeAnswerRecordId);
}