package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("user")
public class UserEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private String username;
    private String email;
    private String passwordHash;
    private String nickname;
    private String avatar;
    private String bio;

    private String role;

    // v2 fields
    private String gesturePattern;
    private Boolean isBanned;
    private Boolean isMuted;
    private Boolean showBadge;
    private String passwordResetToken;
    private LocalDateTime passwordResetExpire;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
