SET @ddl=(SELECT IF(
    COUNT(*)=0,
    'ALTER TABLE article ADD COLUMN media_access_version BIGINT NOT NULL DEFAULT 1 AFTER scheduled_at',
    'SELECT 1'
) FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='article' AND column_name='media_access_version');
PREPARE s FROM @ddl;
EXECUTE s;
DEALLOCATE PREPARE s;

UPDATE article SET media_access_version=1 WHERE media_access_version IS NULL OR media_access_version<1;
