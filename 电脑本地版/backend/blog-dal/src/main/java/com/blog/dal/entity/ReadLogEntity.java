package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 文章版本阅读日志。
 *
 * <p>登录用户用于未读/关注新内容判断，匿名访问可记录 IP；归档当前版本时，
 * versionId=0 的记录会迁移到新快照 ID。</p>
 */
@Data
@TableName("read_log")
public class ReadLogEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private Long userId;
    private Long articleId;
    private Long versionId;
    private String ipAddress;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
