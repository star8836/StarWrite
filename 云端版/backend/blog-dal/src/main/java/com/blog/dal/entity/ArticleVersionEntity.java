package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import java.time.LocalDateTime;

/**
 * 已归档文章版本快照。
 *
 * <p>每条快照拥有独立标题、正文、发布时间和互动统计；其主键同时被评论、
 * 点赞、阅读日志的 version_id 引用。删除/重排版本时必须维护这些关联。</p>
 */
@Data
@TableName("article_version")
public class ArticleVersionEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long articleId;
    private Long userId;
    private String title;
    private String summary;
    private String content;
    private String coverImage;
    private String visibility;
    private Integer versionNo;
    private Integer displayOrder;
    private String displayName;
    private Integer viewCount;
    private Integer likeCount;
    private Integer commentCount;
    private LocalDateTime publishedAt;
    private LocalDateTime createdAt;
}
