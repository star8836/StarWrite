package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 用户账号与公开资料实体。
 *
 * <p>密码和手势只保存 BCrypt 哈希；Controller 返回实体前必须清空这些字段。
 * banned/muted 及其截止时间用于后端实时权限判断，不能只用于界面显示。</p>
 */
@Data
@TableName("user")
public class UserEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private String username;
    private String email;
    private LocalDateTime emailVerifiedAt;
    private String passwordHash;
    private String nickname;
    private String avatar;
    private String bio;

    private String role;

    // 账号安全/治理字段：手势密码、封禁/禁言状态及到期时间。
    private String gesturePattern;
    private Boolean isBanned;
    private Boolean isMuted;
    private LocalDateTime bannedUntil;
    private LocalDateTime mutedUntil;
    private Boolean showBadge;
    private String passwordResetToken;
    private LocalDateTime passwordResetExpire;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
