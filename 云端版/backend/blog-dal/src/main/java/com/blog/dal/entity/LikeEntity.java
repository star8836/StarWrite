package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 用户对某个文章版本的点赞记录。
 *
 * <p>数据库唯一约束应覆盖 userId + articleId + versionId，业务层通过原子计数更新
 * 在并发请求下维护去重记录与展示计数。</p>
 */
@Data
@TableName("user_like")
public class LikeEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private Long userId;
    private Long articleId;
    private Long versionId;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
