-- StarWrite compatibility migration. This migration only creates/adds objects;
-- it never truncates or rebuilds existing production tables.

CREATE TABLE IF NOT EXISTS user_hidden_tag (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  tag_id BIGINT NOT NULL,
  UNIQUE KEY uk_user_hidden_tag(user_id,tag_id),
  KEY idx_hidden_tag_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS article_version (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  article_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  title VARCHAR(200) NOT NULL,
  summary VARCHAR(300),
  content LONGTEXT NOT NULL,
  cover_image VARCHAR(500),
  visibility VARCHAR(20) NOT NULL,
  version_no INT NOT NULL,
  display_order INT NOT NULL DEFAULT 0,
  display_name VARCHAR(100),
  view_count INT NOT NULL DEFAULT 0,
  like_count INT NOT NULL DEFAULT 0,
  comment_count INT NOT NULL DEFAULT 0,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_article_version(article_id,display_order),
  CONSTRAINT fk_version_article FOREIGN KEY(article_id) REFERENCES article(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS registration_audit (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  ip_hash CHAR(64) NOT NULL,
  device_hash CHAR(64),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_registration_ip(ip_hash,created_at),
  KEY idx_registration_device(device_hash,created_at),
  KEY idx_registration_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS media_upload (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  file_name VARCHAR(180) NOT NULL,
  media_type VARCHAR(80) NOT NULL,
  file_size BIGINT NOT NULL,
  path VARCHAR(500),
  reference_count INT NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  last_error VARCHAR(500),
  deleted_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_media_upload_file(file_name),
  KEY idx_media_upload_user_time(user_id,created_at),
  KEY idx_media_upload_cleanup(status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS publication_audit (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  article_id BIGINT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_publication_user_time(user_id,created_at),
  KEY idx_publication_article(article_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- MySQL-compatible conditional column additions.
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN global_pinned TINYINT(1) NOT NULL DEFAULT 0','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='global_pinned'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN pin_type VARCHAR(20) NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='pin_type'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN pinned_until DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='pinned_until'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN pinned_from DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='pinned_from'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN current_version_order INT NOT NULL DEFAULT 1000000','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='current_version_order'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN current_version_published_at DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='current_version_published_at'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN current_version_name VARCHAR(100) NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='current_version_name'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN history_title VARCHAR(200) NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='history_title'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN history_content LONGTEXT NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='history_content'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article ADD COLUMN history_cover_image VARCHAR(500) NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article' AND column_name='history_cover_image'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article_version ADD COLUMN published_at DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article_version' AND column_name='published_at'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article_version ADD COLUMN display_name VARCHAR(100) NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article_version' AND column_name='display_name'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article_version ADD COLUMN view_count INT NOT NULL DEFAULT 0','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article_version' AND column_name='view_count'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article_version ADD COLUMN like_count INT NOT NULL DEFAULT 0','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article_version' AND column_name='like_count'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE article_version ADD COLUMN comment_count INT NOT NULL DEFAULT 0','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article_version' AND column_name='comment_count'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE comment ADD COLUMN version_id BIGINT NOT NULL DEFAULT 0','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='comment' AND column_name='version_id'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE user_like ADD COLUMN version_id BIGINT NOT NULL DEFAULT 0','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='user_like' AND column_name='version_id'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE read_log ADD COLUMN version_id BIGINT NOT NULL DEFAULT 0','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='read_log' AND column_name='version_id'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE media_upload ADD COLUMN path VARCHAR(500) NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='media_upload' AND column_name='path'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE media_upload ADD COLUMN reference_count INT NOT NULL DEFAULT 0','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='media_upload' AND column_name='reference_count'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE media_upload ADD COLUMN status VARCHAR(30) NOT NULL DEFAULT ''active''','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='media_upload' AND column_name='status'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE media_upload ADD COLUMN last_error VARCHAR(500) NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='media_upload' AND column_name='last_error'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE media_upload ADD COLUMN deleted_at DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='media_upload' AND column_name='deleted_at'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

UPDATE article SET current_version_published_at=COALESCE(current_version_published_at,created_at);
UPDATE article_version SET published_at=COALESCE(published_at,created_at);
UPDATE media_upload SET path=CONCAT('/uploads/',file_name) WHERE path IS NULL OR path='';
ALTER TABLE notification MODIFY COLUMN type VARCHAR(30) NOT NULL;

-- Query-supporting indexes; conditionally create to remain compatible with old databases.
SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE INDEX idx_comment_article_version_parent_time ON comment(article_id,version_id,parent_id,created_at)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='comment' AND index_name='idx_comment_article_version_parent_time'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE INDEX idx_read_user_article_version_time ON read_log(user_id,article_id,version_id,created_at)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='read_log' AND index_name='idx_read_user_article_version_time'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE INDEX idx_article_public_feed ON article(status,moderation_status,visibility,current_version_published_at)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='article' AND index_name='idx_article_public_feed'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

-- Old installations may not have had a version-aware unique key. Keep the
-- oldest real interaction and remove only duplicate rows before adding it.
DELETE newer FROM user_like newer
JOIN user_like older
  ON older.user_id=newer.user_id
 AND older.article_id=newer.article_id
 AND older.version_id=newer.version_id
 AND older.id<newer.id;
UPDATE article a SET
  like_count=(SELECT COUNT(*) FROM user_like l WHERE l.article_id=a.id AND l.version_id=0),
  comment_count=(SELECT COUNT(*) FROM comment c WHERE c.article_id=a.id AND c.version_id=0);
UPDATE article_version v SET
  like_count=(SELECT COUNT(*) FROM user_like l WHERE l.article_id=v.article_id AND l.version_id=v.id),
  comment_count=(SELECT COUNT(*) FROM comment c WHERE c.article_id=v.article_id AND c.version_id=v.id);
SET @ddl=(SELECT IF(COUNT(*)>0,'ALTER TABLE user_like DROP INDEX uk_user_article','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='user_like' AND index_name='uk_user_article'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE UNIQUE INDEX uk_user_article_version ON user_like(user_id,article_id,version_id)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='user_like' AND index_name='uk_user_article_version'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
