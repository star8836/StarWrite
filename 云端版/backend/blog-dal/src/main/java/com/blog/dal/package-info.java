/**
 * 数据访问层（DAL）。
 *
 * <p>{@code entity} 与 MySQL 表一一映射，{@code mapper} 使用 MyBatis-Plus
 * 完成 CRUD 和少量定制 SQL，{@code config} 统一填充创建/更新时间。
 * 本层只表达持久化结构，不决定“谁可以做什么”等业务权限。</p>
 */
package com.blog.dal;
