package com.blog.dal.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.blog.dal.entity.MessageEntity;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface MessageMapper extends BaseMapper<MessageEntity> {
}
