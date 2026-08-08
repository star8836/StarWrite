package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("access_request")
public class AccessRequestEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private Long articleId;
    private Long requesterId;
    private String reason;
    private String templateType;  // brief, study, academic
    private String status;        // pending, approved, rejected
    private String reply;

    private LocalDateTime reviewedAt;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
