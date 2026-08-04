SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN deleted_at DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='deleted_at'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN scheduled_at DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='scheduled_at'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE comment ADD COLUMN edited_at DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='comment' AND column_name='edited_at'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE comment ADD COLUMN withdrawn_at DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='comment' AND column_name='withdrawn_at'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE user_bookmark ADD COLUMN folder_id BIGINT NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='user_bookmark' AND column_name='folder_id'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

CREATE TABLE IF NOT EXISTS bookmark_folder (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  name VARCHAR(80) NOT NULL,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_bookmark_folder_name(user_id,name),
  KEY idx_bookmark_folder_user(user_id,created_at),
  CONSTRAINT fk_bookmark_folder_user FOREIGN KEY(user_id) REFERENCES user(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_preference (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  notification_type VARCHAR(40) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_notification_preference(user_id,notification_type),
  CONSTRAINT fk_notification_preference_user FOREIGN KEY(user_id) REFERENCES user(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS browsing_history (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  article_id BIGINT NOT NULL,
  viewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_browsing_history(user_id,article_id),
  KEY idx_browsing_history_user_time(user_id,viewed_at),
  CONSTRAINT fk_browsing_history_user FOREIGN KEY(user_id) REFERENCES user(id) ON DELETE CASCADE,
  CONSTRAINT fk_browsing_history_article FOREIGN KEY(article_id) REFERENCES article(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_reset_challenge (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  email VARCHAR(255) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_email_reset_user_time(user_id,created_at),
  KEY idx_email_reset_email_time(email,created_at),
  CONSTRAINT fk_email_reset_user FOREIGN KEY(user_id) REFERENCES user(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS broadcast_job (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  administrator_id BIGINT NOT NULL,
  content VARCHAR(1000) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  total_count INT NOT NULL DEFAULT 0,
  sent_count INT NOT NULL DEFAULT 0,
  failed_count INT NOT NULL DEFAULT 0,
  cancel_requested TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME NULL,
  KEY idx_broadcast_job_time(created_at),
  CONSTRAINT fk_broadcast_job_admin FOREIGN KEY(administrator_id) REFERENCES user(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_event (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_id BIGINT NULL,
  actor_name VARCHAR(100),
  actor_role VARCHAR(30),
  action VARCHAR(80) NOT NULL,
  target VARCHAR(255),
  result VARCHAR(40) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_event_time(created_at),
  KEY idx_audit_event_actor(actor_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE INDEX idx_article_owner_status_deleted ON article(user_id,status,deleted_at,created_at)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='article' AND index_name='idx_article_owner_status_deleted'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE INDEX idx_article_scheduled ON article(status,scheduled_at)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='article' AND index_name='idx_article_scheduled'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE INDEX idx_message_sender_time ON user_message(sender_id,created_at)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='user_message' AND index_name='idx_message_sender_time'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE INDEX idx_comment_article_version_parent ON comment(article_id,version_id,parent_id,created_at)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='comment' AND index_name='idx_comment_article_version_parent'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
