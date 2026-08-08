package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

@Data
@TableName("article")
public class ArticleEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private Long userId;
    private String title;
    private String summary;
    private String content;
    private String coverImage;
    private String visibility;  // public, private, title_only
    private String status;      // draft, published
    private String moderationStatus; // pending, approved, rejected
    private String moderationReason;

    private Integer viewCount;
    private Integer likeCount;
    private Integer commentCount;
    private Boolean isEsSynced;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    // 非数据库字段
    @TableField(exist = false)
    private String authorName;

    @TableField(exist = false)
    private List<String> tags;

    @TableField(exist = false)
    private Boolean read;

    @TableField(exist = false)
    private Boolean following;
}
