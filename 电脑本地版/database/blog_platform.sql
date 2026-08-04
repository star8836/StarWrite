-- ==============================================
-- StarWrite 博客写作平台 - 完整建库脚本
-- 技术栈: MySQL 8.0+
-- 使用方式: mysql -u root -p < blog_platform.sql
-- ==============================================

CREATE DATABASE IF NOT EXISTS blog_platform
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE blog_platform;

-- ==============================================
-- 1. 用户表
-- ==============================================
CREATE TABLE `user` (
    `id`                   BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `username`             VARCHAR(50)  NOT NULL COMMENT '用户名',
    `email`                VARCHAR(100) DEFAULT NULL COMMENT '邮箱',
    `password_hash`        VARCHAR(255) NOT NULL COMMENT '加密密码(BCrypt)',
    `nickname`             VARCHAR(50)  DEFAULT NULL COMMENT '昵称',
    `avatar`               VARCHAR(500) DEFAULT NULL COMMENT '头像URL',
    `bio`                  VARCHAR(200) DEFAULT NULL COMMENT '个人简介',
    `role`                 ENUM('user','admin') NOT NULL DEFAULT 'user' COMMENT '角色',
    `gesture_pattern`      VARCHAR(100) DEFAULT NULL COMMENT '九宫格手势密码(点位序列)',
    `is_banned`            TINYINT(1)   NOT NULL DEFAULT 0  COMMENT '是否封禁',
    `is_muted`             TINYINT(1)   NOT NULL DEFAULT 0  COMMENT '是否禁言',
    `banned_until`         DATETIME     DEFAULT NULL COMMENT '封禁到期时间，空且已封禁表示永久',
    `muted_until`          DATETIME     DEFAULT NULL COMMENT '禁言到期时间，空且已禁言表示永久',
    `show_badge`           TINYINT(1)   NOT NULL DEFAULT 1  COMMENT '是否显示未读红点',
    `password_reset_token`  VARCHAR(100) DEFAULT NULL COMMENT '密码重置令牌',
    `password_reset_expire` DATETIME     DEFAULT NULL COMMENT '重置令牌过期时间',
    `created_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_username` (`username`),
    UNIQUE KEY `uk_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户表';

-- ==============================================
-- 2. 文章表
-- ==============================================
CREATE TABLE `article` (
    `id`                 BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `user_id`            BIGINT       NOT NULL COMMENT '作者ID',
    `title`              VARCHAR(200) NOT NULL COMMENT '标题',
    `summary`            VARCHAR(300) DEFAULT NULL COMMENT '摘要(80-150字)',
    `content`            LONGTEXT     NOT NULL COMMENT '正文内容',
    `cover_image`        VARCHAR(500) DEFAULT NULL COMMENT '封面图URL',
    `visibility`         ENUM('public','private','title_only') NOT NULL DEFAULT 'public' COMMENT '可见权限',
    `status`             ENUM('draft','published') NOT NULL DEFAULT 'draft' COMMENT '状态',
    `moderation_status`  ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending' COMMENT '审核状态',
    `moderation_reason`  VARCHAR(500) DEFAULT NULL COMMENT '审核不通过原因',
    `view_count`         INT          NOT NULL DEFAULT 0 COMMENT '阅读数',
    `like_count`         INT          NOT NULL DEFAULT 0 COMMENT '点赞数',
    `comment_count`      INT          NOT NULL DEFAULT 0 COMMENT '评论数',
    `is_es_synced`       TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'ES同步标记 0-未同步 1-已同步',
    `global_pinned`      TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '管理员全站置顶',
    `pin_type`           VARCHAR(20)  DEFAULT NULL COMMENT '置顶类型 permanent/until/once',
    `pinned_from`        DATETIME     DEFAULT NULL COMMENT '定时置顶开始时间',
    `pinned_until`       DATETIME     DEFAULT NULL COMMENT '定时置顶截止时间',
    `current_version_order` INT       NOT NULL DEFAULT 1000000 COMMENT '当前版本自定义展示顺序',
    `current_version_published_at` DATETIME DEFAULT NULL COMMENT '当前版本发布时间',
    `current_version_name` VARCHAR(100) DEFAULT NULL COMMENT '当前版本自定义名称',
    `history_title` VARCHAR(200) DEFAULT NULL COMMENT '版本合集标题',
    `history_content` LONGTEXT DEFAULT NULL COMMENT '版本合集正文',
    `history_cover_image` VARCHAR(500) DEFAULT NULL COMMENT '版本合集封面',
    `created_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_user_id` (`user_id`),
    KEY `idx_visibility` (`visibility`),
    KEY `idx_created_at` (`created_at`),
    KEY `idx_status` (`status`),
    CONSTRAINT `fk_article_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文章表';

CREATE TABLE `article_version` (
    `id`            BIGINT       NOT NULL AUTO_INCREMENT,
    `article_id`    BIGINT       NOT NULL,
    `user_id`       BIGINT       NOT NULL,
    `title`         VARCHAR(200) NOT NULL,
    `summary`       VARCHAR(300) DEFAULT NULL,
    `content`       LONGTEXT     NOT NULL,
    `cover_image`   VARCHAR(500) DEFAULT NULL,
    `visibility`    VARCHAR(20)  NOT NULL,
    `version_no`    INT          NOT NULL,
    `display_order` INT          NOT NULL DEFAULT 0,
    `display_name`  VARCHAR(100) DEFAULT NULL,
    `view_count` INT NOT NULL DEFAULT 0,
    `like_count` INT NOT NULL DEFAULT 0,
    `comment_count` INT NOT NULL DEFAULT 0,
    `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_article_version` (`article_id`, `display_order`),
    CONSTRAINT `fk_version_article` FOREIGN KEY (`article_id`) REFERENCES `article` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文章历史版本';

-- ==============================================
-- 3. 标签表
-- ==============================================
CREATE TABLE `tag` (
    `id`   BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `name` VARCHAR(50) NOT NULL COMMENT '标签名',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='标签表';

-- ==============================================
-- 4. 文章-标签关联表
-- ==============================================
CREATE TABLE `article_tag` (
    `id`         BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `article_id` BIGINT NOT NULL COMMENT '文章ID',
    `tag_id`     BIGINT NOT NULL COMMENT '标签ID',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_article_tag` (`article_id`, `tag_id`),
    KEY `idx_tag_id` (`tag_id`),
    CONSTRAINT `fk_article_tag_article` FOREIGN KEY (`article_id`) REFERENCES `article` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_article_tag_tag` FOREIGN KEY (`tag_id`) REFERENCES `tag` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文章-标签关联表';

CREATE TABLE `user_custom_tag` (
    `id`      BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `user_id` BIGINT NOT NULL COMMENT '创建者ID',
    `tag_id`  BIGINT NOT NULL COMMENT '标签ID',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_custom_tag` (`tag_id`),
    KEY `idx_custom_tag_user` (`user_id`),
    CONSTRAINT `fk_custom_tag_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_custom_tag_tag` FOREIGN KEY (`tag_id`) REFERENCES `tag` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户自定义标签归属表';

CREATE TABLE `user_hidden_tag` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NOT NULL,
    `tag_id` BIGINT NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_user_hidden_tag` (`user_id`, `tag_id`),
    KEY `idx_hidden_tag_user` (`user_id`),
    CONSTRAINT `fk_hidden_tag_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_hidden_tag_tag` FOREIGN KEY (`tag_id`) REFERENCES `tag` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户隐藏标签表';

-- ==============================================
-- 5. 评论表
-- ==============================================
CREATE TABLE `comment` (
    `id`         BIGINT   NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `article_id` BIGINT   NOT NULL COMMENT '文章ID',
    `version_id` BIGINT   NOT NULL DEFAULT 0 COMMENT '文章版本ID，0为当前版本',
    `user_id`    BIGINT   NOT NULL COMMENT '评论者ID',
    `parent_id`  BIGINT   DEFAULT NULL COMMENT '父评论ID(回复)',
    `content`    TEXT     NOT NULL COMMENT '评论内容',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (`id`),
    KEY `idx_article_id` (`article_id`),
    KEY `idx_user_id` (`user_id`),
    KEY `idx_parent_id` (`parent_id`),
    CONSTRAINT `fk_comment_article` FOREIGN KEY (`article_id`) REFERENCES `article` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_comment_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_comment_parent` FOREIGN KEY (`parent_id`) REFERENCES `comment` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='评论表';

-- ==============================================
-- 6. 点赞表
-- ==============================================
CREATE TABLE `user_like` (
    `id`         BIGINT   NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `user_id`    BIGINT   NOT NULL COMMENT '点赞者ID',
    `article_id` BIGINT   NOT NULL COMMENT '文章ID',
    `version_id` BIGINT   NOT NULL DEFAULT 0 COMMENT '文章版本ID，0为当前版本',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_user_article_version` (`user_id`, `article_id`, `version_id`),
    KEY `idx_article_id` (`article_id`),
    CONSTRAINT `fk_like_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_like_article` FOREIGN KEY (`article_id`) REFERENCES `article` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='点赞表';

-- ==============================================
-- 7. 关注表
-- ==============================================
CREATE TABLE `user_follow` (
    `id`          BIGINT   NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `follower_id` BIGINT   NOT NULL COMMENT '关注者ID',
    `followee_id` BIGINT   NOT NULL COMMENT '被关注者ID',
    `created_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_follower_followee` (`follower_id`, `followee_id`),
    KEY `idx_followee` (`followee_id`),
    CONSTRAINT `fk_follow_follower` FOREIGN KEY (`follower_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_follow_followee` FOREIGN KEY (`followee_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='关注表';

-- ==============================================
-- 8. 访问申请表
-- ==============================================
CREATE TABLE `access_request` (
    `id`            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `article_id`    BIGINT       NOT NULL COMMENT '文章ID',
    `requester_id`  BIGINT       NOT NULL COMMENT '申请者ID',
    `reason`        VARCHAR(500) NOT NULL COMMENT '申请理由',
    `template_type` ENUM('brief','study','academic') DEFAULT NULL COMMENT '模板类型',
    `status`        ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending' COMMENT '状态',
    `reply`         VARCHAR(500) DEFAULT NULL COMMENT '审核回复',
    `reviewed_at`   DATETIME     DEFAULT NULL COMMENT '审核时间',
    `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (`id`),
    KEY `idx_article_status` (`article_id`, `status`),
    KEY `idx_requester` (`requester_id`),
    CONSTRAINT `fk_access_request_article` FOREIGN KEY (`article_id`) REFERENCES `article` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_access_request_user` FOREIGN KEY (`requester_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='访问申请表';

-- ==============================================
-- 9. 用户风格模板表
-- ==============================================
CREATE TABLE `style_template` (
    `id`             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `user_id`        BIGINT       NOT NULL COMMENT '所有者ID',
    `name`           VARCHAR(100) NOT NULL COMMENT '模板名称',
    `description`    VARCHAR(300) DEFAULT NULL COMMENT '模板描述',
    `style_vector`   TEXT         DEFAULT NULL COMMENT '风格特征(JSON格式)',
    `type`           ENUM('celebrity','custom') NOT NULL COMMENT '类型: celebrity-名人预设, custom-用户自定义',
    `reference_text` LONGTEXT     DEFAULT NULL COMMENT '风格参考原文',
    `created_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `updated_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `idx_user_id` (`user_id`),
    CONSTRAINT `fk_style_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户风格模板表';

-- ==============================================
-- 10. 通知表
-- ==============================================
CREATE TABLE `notification` (
    `id`         BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `user_id`    BIGINT       NOT NULL COMMENT '接收者ID',
    `type`       VARCHAR(50)  NOT NULL COMMENT '通知类型',
    `content`    VARCHAR(500) NOT NULL COMMENT '通知内容',
    `related_id` BIGINT       DEFAULT NULL COMMENT '关联业务ID(文章/评论ID)',
    `is_read`    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否已读 0-未读 1-已读',
    `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (`id`),
    KEY `idx_user_read` (`user_id`, `is_read`),
    CONSTRAINT `fk_notification_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知表';

-- ==============================================
-- 11. 阅读记录表
-- ==============================================
CREATE TABLE `read_log` (
    `id`         BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `user_id`    BIGINT       DEFAULT NULL COMMENT '读者ID(游客可为空)',
    `article_id` BIGINT       NOT NULL COMMENT '文章ID',
    `version_id` BIGINT       NOT NULL DEFAULT 0 COMMENT '文章版本ID，0为当前版本',
    `ip_address` VARCHAR(45)  DEFAULT NULL COMMENT '请求IP',
    `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '阅读时间',
    PRIMARY KEY (`id`),
    KEY `idx_article_id` (`article_id`),
    KEY `idx_user_id` (`user_id`),
    CONSTRAINT `fk_readlog_article` FOREIGN KEY (`article_id`) REFERENCES `article` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='阅读记录表';

-- ==============================================
-- 12. 用户私信表
-- ==============================================
CREATE TABLE `user_message` (
    `id`             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `sender_id`      BIGINT       NOT NULL COMMENT '发送者ID',
    `receiver_id`    BIGINT       NOT NULL COMMENT '接收者ID',
    `content`        VARCHAR(2000) NOT NULL COMMENT '消息内容',
    `mutual_at_send` TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '发送时是否互相关注',
    `is_read`        TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否已读',
    `created_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '发送时间',
    PRIMARY KEY (`id`),
    KEY `idx_message_sender_receiver` (`sender_id`, `receiver_id`, `created_at`),
    KEY `idx_message_receiver_read` (`receiver_id`, `is_read`),
    CONSTRAINT `fk_message_sender` FOREIGN KEY (`sender_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_message_receiver` FOREIGN KEY (`receiver_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户私信表';

CREATE TABLE `conversation_preference` (
    `id`            BIGINT     NOT NULL AUTO_INCREMENT,
    `user_id`       BIGINT     NOT NULL COMMENT '设置者',
    `other_user_id` BIGINT     NOT NULL COMMENT '会话对方',
    `is_muted`      TINYINT(1) NOT NULL DEFAULT 0,
    `is_pinned`     TINYINT(1) NOT NULL DEFAULT 0,
    `is_hidden`     TINYINT(1) NOT NULL DEFAULT 0,
    `is_blocked`    TINYINT(1) NOT NULL DEFAULT 0,
    `cleared_at`    DATETIME   DEFAULT NULL,
    `created_at`    DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`    DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_conversation_preference` (`user_id`, `other_user_id`),
    KEY `idx_conversation_preference_blocked` (`user_id`, `is_blocked`),
    CONSTRAINT `fk_conversation_preference_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_conversation_preference_other` FOREIGN KEY (`other_user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='会话免打扰、置顶、隐藏和拉黑设置';

-- ==============================================
-- 13. 会话撤销表
-- ==============================================
CREATE TABLE `revoked_token` (
    `jti`        VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    PRIMARY KEY (`jti`),
    KEY `idx_revoked_token_expiry` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='已撤销 JWT';

CREATE TABLE `user_token_cutoff` (
    `user_id`     BIGINT NOT NULL,
    `valid_after` DATETIME(3) NOT NULL,
    PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户会话失效时间';

-- ==============================================
-- 初始化数据：预设标签（15个分类）
-- ==============================================
INSERT INTO `tag` (`name`) VALUES
('技术'), ('生活'), ('文艺'), ('职场'), ('教育'),
('科技'), ('随笔'), ('旅行'), ('美食'), ('设计'),
('编程'), ('人工智能'), ('读书'), ('情感'), ('商业');

-- ==============================================
-- 初始化管理员账号
-- 用户名: 请填写您的管理员账号
-- 密  码: 请填写您的管理员账号
-- 角  色: admin
-- BCrypt哈希由后端生成，此处使用预计算哈希
-- 若已存在则跳过
-- ==============================================
INSERT INTO `user` (`username`, `email`, `password_hash`, `nickname`, `role`, `is_banned`, `is_muted`, `show_badge`, `created_at`, `updated_at`)
SELECT '请填写您的管理员账号', 'admin@starwrite.com', '$2b$10$vayJ.4lY2D97DGBpGUiHKOSHUiOtfl5m9so8kLEmbOLRT/ASsgaYe', '管理员', 'admin', 0, 0, 1, NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM `user` WHERE `username` = '请填写您的管理员账号');
