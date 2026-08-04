package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@TableName("user_bookmark")
public class BookmarkEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long userId;
    private Long articleId;
    private Long folderId;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
