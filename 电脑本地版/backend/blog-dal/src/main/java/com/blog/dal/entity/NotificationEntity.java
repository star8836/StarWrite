package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("notification")
public class NotificationEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private Long userId;
    private String type;    // comment, like, access_req, access_resp, system
    private String content;
    private Long relatedId;
    private Long articleId;
    private Long commentId;
    private Long actorUserId;
    private Boolean isRead;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
