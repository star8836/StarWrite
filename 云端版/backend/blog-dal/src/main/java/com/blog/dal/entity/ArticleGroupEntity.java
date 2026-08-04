package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

@Data
@TableName("article_group")
public class ArticleGroupEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long articleId;
    private Long groupId;
}
