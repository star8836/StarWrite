package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@TableName("group_remark")
public class GroupRemarkEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long ownerId;
    private Long groupId;
    private String remark;
    private LocalDateTime updatedAt;
}
