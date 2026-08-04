CREATE TABLE IF NOT EXISTS `user_access_identity` (
    `user_id` BIGINT NOT NULL,
    `ip_address` VARCHAR(45) DEFAULT NULL,
    `device_id` VARCHAR(160) DEFAULT NULL,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`user_id`),
    KEY `idx_access_identity_ip` (`ip_address`),
    KEY `idx_access_identity_device` (`device_id`),
    CONSTRAINT `fk_access_identity_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `security_access_ban` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `ban_type` VARCHAR(16) NOT NULL,
    `ban_value` VARCHAR(160) NOT NULL,
    `reason` VARCHAR(255) DEFAULT NULL,
    `expires_at` DATETIME DEFAULT NULL,
    `active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_by` BIGINT NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_access_ban_lookup` (`ban_type`, `ban_value`, `active`, `expires_at`),
    KEY `idx_access_ban_created` (`created_at`),
    CONSTRAINT `fk_access_ban_admin` FOREIGN KEY (`created_by`) REFERENCES `user` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
