/**
 * MySQL 业务表实体。
 *
 * <p>理解文章模型时重点关注 {@code ArticleEntity}（当前版本）与
 * {@code ArticleVersionEntity}（历史快照）；评论、点赞和阅读日志通过
 * {@code versionId} 归属到具体版本。Lombok 负责生成样板访问器。</p>
 */
package com.blog.dal.entity;
