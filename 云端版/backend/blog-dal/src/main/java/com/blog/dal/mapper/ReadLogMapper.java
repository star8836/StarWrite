package com.blog.dal.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.blog.dal.entity.ReadLogEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface ReadLogMapper extends BaseMapper<ReadLogEntity> {
    @Update("UPDATE read_log SET version_id = 0 WHERE article_id = #{articleId} AND version_id = #{versionId}")
    int moveVersionToCurrent(@Param("articleId") Long articleId, @Param("versionId") Long versionId);
}
