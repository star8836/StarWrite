package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 版本级评论。versionId=0 指向 article 当前版本，正数指向历史快照；
 * parentId 构成回复树，但父子评论必须属于同一 articleId/versionId。
 */
@Data
@TableName("comment")
public class CommentEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private Long articleId;
    private Long versionId;
    private Long userId;
    private Long parentId;
    private String content;
    private LocalDateTime editedAt;
    private LocalDateTime withdrawnAt;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
