package com.blog.dal.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.blog.dal.entity.ArticleEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ArticleMapper extends BaseMapper<ArticleEntity> {

    @Select("SELECT * FROM article WHERE visibility IN ('public', 'title_only') AND status = 'published' AND moderation_status = 'approved' ORDER BY RAND() LIMIT #{limit}")
    List<ArticleEntity> selectRandomPublic(int limit);

    @Select("SELECT COALESCE(SUM(like_count), 0) FROM article WHERE user_id = #{userId}")
    Long selectTotalLikesByUserId(Long userId);

    @Select("SELECT COALESCE(SUM(comment_count), 0) FROM article WHERE user_id = #{userId}")
    Long selectTotalCommentsByUserId(Long userId);
}
