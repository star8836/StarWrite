package com.blog.dal.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.blog.dal.entity.ArticleVersionEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Update;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ArticleVersionMapper extends BaseMapper<ArticleVersionEntity> {
    @Update("UPDATE article_version SET view_count=GREATEST(0,COALESCE(view_count,0)+1) WHERE id=#{id} AND article_id=#{articleId}")
    int incrementViewCount(@Param("articleId") Long articleId, @Param("id") Long id);

    @Update("UPDATE article_version SET like_count=GREATEST(0,COALESCE(like_count,0)+#{delta}) WHERE id=#{id} AND article_id=#{articleId}")
    int adjustLikeCount(@Param("articleId") Long articleId, @Param("id") Long id, @Param("delta") int delta);

    @Update("UPDATE article_version SET comment_count=GREATEST(0,COALESCE(comment_count,0)+#{delta}) WHERE id=#{id} AND article_id=#{articleId}")
    int adjustCommentCount(@Param("articleId") Long articleId, @Param("id") Long id, @Param("delta") int delta);
}
