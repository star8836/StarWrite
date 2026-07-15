package com.blog.dal.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.blog.dal.entity.NotificationEntity;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface NotificationMapper extends BaseMapper<NotificationEntity> {
}
