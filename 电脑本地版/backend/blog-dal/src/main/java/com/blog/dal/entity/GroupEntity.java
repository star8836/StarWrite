package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

/**
 * 用户群组主体。
 *
 * <p>status 从 forming（等待足够邀请同意）进入 active；成员不足或主动删除后进入
 * dissolved，相关待处理邀请会被取消。</p>
 */
@Data
@TableName("user_group")
public class GroupEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private String name;
    private String coverImage;
    private Long ownerId;
    private String status;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
