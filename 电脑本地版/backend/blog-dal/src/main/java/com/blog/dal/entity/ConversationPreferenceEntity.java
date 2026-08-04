package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("conversation_preference")
public class ConversationPreferenceEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long userId;
    private Long otherUserId;
    private Boolean isMuted;
    private Boolean isPinned;
    private Boolean isHidden;
    private Boolean isBlocked;
    private LocalDateTime clearedAt;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
