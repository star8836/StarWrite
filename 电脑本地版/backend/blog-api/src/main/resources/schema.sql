CREATE TABLE IF NOT EXISTS `user_message` (
    `id`             BIGINT        NOT NULL AUTO_INCREMENT,
    `sender_id`      BIGINT        NOT NULL,
    `receiver_id`    BIGINT        NOT NULL,
    `content`        VARCHAR(2000) NOT NULL,
    `mutual_at_send` TINYINT(1)    NOT NULL DEFAULT 0,
    `is_read`        TINYINT(1)    NOT NULL DEFAULT 0,
    `created_at`     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_message_sender_receiver` (`sender_id`, `receiver_id`, `created_at`),
    KEY `idx_message_receiver_read` (`receiver_id`, `is_read`),
    CONSTRAINT `fk_message_sender` FOREIGN KEY (`sender_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_message_receiver` FOREIGN KEY (`receiver_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @add_banned_until = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE `user` ADD COLUMN `banned_until` DATETIME NULL AFTER `is_muted`',
    'SELECT 1') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user' AND COLUMN_NAME = 'banned_until');
PREPARE add_banned_until_stmt FROM @add_banned_until;
EXECUTE add_banned_until_stmt;
DEALLOCATE PREPARE add_banned_until_stmt;

SET @add_muted_until = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE `user` ADD COLUMN `muted_until` DATETIME NULL AFTER `banned_until`',
    'SELECT 1') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user' AND COLUMN_NAME = 'muted_until');
PREPARE add_muted_until_stmt FROM @add_muted_until;
EXECUTE add_muted_until_stmt;
DEALLOCATE PREPARE add_muted_until_stmt;

CREATE TABLE IF NOT EXISTS `conversation_preference` (
    `id`            BIGINT     NOT NULL AUTO_INCREMENT,
    `user_id`       BIGINT     NOT NULL,
    `other_user_id` BIGINT     NOT NULL,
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_custom_tag` (
    `id`      BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NOT NULL,
    `tag_id`  BIGINT NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_custom_tag` (`tag_id`),
    KEY `idx_custom_tag_user` (`user_id`),
    CONSTRAINT `fk_custom_tag_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_custom_tag_tag` FOREIGN KEY (`tag_id`) REFERENCES `tag` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `revoked_token` (
    `jti`        VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    PRIMARY KEY (`jti`),
    KEY `idx_revoked_token_expiry` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_token_cutoff` (
    `user_id`     BIGINT NOT NULL,
    `valid_after` DATETIME(3) NOT NULL,
    PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `user_custom_tag` (`user_id`, `tag_id`)
SELECT admin_user.id, tag_item.id
FROM `tag` tag_item
JOIN (SELECT id FROM `user` WHERE role = 'admin' ORDER BY id LIMIT 1) admin_user
WHERE tag_item.name NOT IN ('技术','生活','文艺','职场','教育','科技','随笔','旅行','美食','设计','编程','人工智能','读书','情感','商业');

CREATE TABLE IF NOT EXISTS `user_access_identity` (
    `user_id` BIGINT NOT NULL, `ip_address` VARCHAR(45) DEFAULT NULL, `device_id` VARCHAR(160) DEFAULT NULL,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`user_id`), KEY `idx_access_identity_ip` (`ip_address`), KEY `idx_access_identity_device` (`device_id`),
    CONSTRAINT `fk_access_identity_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `security_access_ban` (
    `id` BIGINT NOT NULL AUTO_INCREMENT, `ban_type` VARCHAR(16) NOT NULL, `ban_value` VARCHAR(160) NOT NULL,
    `reason` VARCHAR(255) DEFAULT NULL, `expires_at` DATETIME DEFAULT NULL, `active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_by` BIGINT NOT NULL, `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`), KEY `idx_access_ban_lookup` (`ban_type`, `ban_value`, `active`, `expires_at`),
    CONSTRAINT `fk_access_ban_admin` FOREIGN KEY (`created_by`) REFERENCES `user` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
