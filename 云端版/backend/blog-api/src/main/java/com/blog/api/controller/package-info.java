/**
 * REST 控制器包。
 *
 * <p>控制器负责参数校验、HTTP 状态/统一响应映射以及当前用户身份的提取；
 * 文章版本、评论计数、群组成员、聊天权限等跨表规则继续下沉到 Service。
 * 路由统一使用 {@code /api/v1} 前缀。</p>
 */
package com.blog.api.controller;
