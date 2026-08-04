package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@TableName("group_invitation")
public class GroupInvitationEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long groupId;
    private Long inviterId;
    private Long inviteeId;
    private String status;
    private LocalDateTime createdAt;
    private LocalDateTime respondedAt;
}
