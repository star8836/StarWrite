package com.blog.dal.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.blog.dal.entity.ReadLogEntity;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface ReadLogMapper extends BaseMapper<ReadLogEntity> {
}
