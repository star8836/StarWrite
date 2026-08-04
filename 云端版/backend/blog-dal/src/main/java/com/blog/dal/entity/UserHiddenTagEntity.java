package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

@Data
@TableName("user_hidden_tag")
public class UserHiddenTagEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long userId;
    private Long tagId;
}
