package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("read_log")
public class ReadLogEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private Long userId;
    private Long articleId;
    private String ipAddress;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
