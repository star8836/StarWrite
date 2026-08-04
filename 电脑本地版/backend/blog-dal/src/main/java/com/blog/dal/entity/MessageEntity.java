package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 点对点消息实体。
 *
 * <p>messageType/relatedId 还可承载群邀请等结构化消息；mutualAtSend 记录发送瞬间
 * 是否互关，便于解释后续关系变化前的历史消息。</p>
 */
@Data
@TableName("user_message")
public class MessageEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long senderId;
    private Long receiverId;
    private String content;
    private String messageType;
    private Long relatedId;
    private Boolean mutualAtSend;
    private Boolean isRead;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
