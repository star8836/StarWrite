package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@TableName("user_remark")
public class UserRemarkEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long ownerId;
    private Long targetUserId;
    private String remark;
    private LocalDateTime updatedAt;
}
