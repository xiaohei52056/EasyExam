package com.easyexam.file.mapper;

import java.time.LocalDateTime;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.easyexam.file.entity.FileObject;

@Mapper
public interface FileObjectMapper extends BaseMapper<FileObject> {

    @Select("SELECT * FROM file_object WHERE file_key = #{fileKey} LIMIT 1 FOR UPDATE")
    FileObject selectByFileKeyForUpdate(@Param("fileKey") String fileKey);

    /**
     * 显式清空绑定字段并回退 TEMP。MyBatis-Plus updateById 默认忽略 null，不能用于解绑。
     */
    @Update("UPDATE file_object SET status = 'TEMP', bound_record_id = NULL, bound_question_id = NULL, "
            + "updated_at = #{updatedAt} WHERE id = #{id} AND status = 'BOUND'")
    int releaseBindingToTemp(@Param("id") Long id, @Param("updatedAt") LocalDateTime updatedAt);
}