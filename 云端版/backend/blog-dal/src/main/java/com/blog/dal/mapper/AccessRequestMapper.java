package com.blog.dal.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.blog.dal.entity.AccessRequestEntity;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface AccessRequestMapper extends BaseMapper<AccessRequestEntity> {
}
