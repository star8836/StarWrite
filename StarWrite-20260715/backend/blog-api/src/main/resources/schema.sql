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
