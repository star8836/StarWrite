/**
 * StarWrite 核心业务层。
 *
 * <p>Service 在事务中编排 Mapper，维护文章版本链、互动计数、访问授权、
 * 关注关系、群组、聊天和通知等跨表不变量。Controller 只做协议适配；
 * 任何可能被多入口复用的校验都应放在本包。</p>
 */
package com.blog.service;
