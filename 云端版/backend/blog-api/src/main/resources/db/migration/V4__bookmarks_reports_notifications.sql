CREATE TABLE IF NOT EXISTS user_bookmark (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  article_id BIGINT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_bookmark_user_article(user_id, article_id),
  KEY idx_bookmark_user_time(user_id, created_at),
  CONSTRAINT fk_bookmark_user FOREIGN KEY(user_id) REFERENCES user(id) ON DELETE CASCADE,
  CONSTRAINT fk_bookmark_article FOREIGN KEY(article_id) REFERENCES article(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS content_report (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  reporter_id BIGINT NOT NULL,
  target_type VARCHAR(20) NOT NULL,
  target_id BIGINT NOT NULL,
  reason VARCHAR(40) NOT NULL,
  details VARCHAR(1000),
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  resolution VARCHAR(1000),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_reporter_target(reporter_id, target_type, target_id),
  KEY idx_report_status_time(status, created_at),
  CONSTRAINT fk_report_user FOREIGN KEY(reporter_id) REFERENCES user(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE notification ADD COLUMN article_id BIGINT NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='notification' AND column_name='article_id'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE notification ADD COLUMN comment_id BIGINT NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='notification' AND column_name='comment_id'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE notification ADD COLUMN actor_user_id BIGINT NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='notification' AND column_name='actor_user_id'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE INDEX idx_notification_user_read_time ON notification(user_id,is_read,created_at)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='notification' AND index_name='idx_notification_user_read_time'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

UPDATE notification n
JOIN comment c ON n.type='comment' AND n.related_id=c.id
SET n.article_id=c.article_id,n.comment_id=c.id
WHERE n.article_id IS NULL;

UPDATE notification n
JOIN user_like l ON n.type='like' AND n.related_id=l.id
SET n.article_id=l.article_id,n.actor_user_id=l.user_id
WHERE n.article_id IS NULL;
