SET @ddl=(SELECT IF(COUNT(*)=0,'ALTER TABLE user ADD COLUMN email_verified_at DATETIME NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='user' AND column_name='email_verified_at'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

UPDATE user SET email=LOWER(TRIM(email)) WHERE email IS NOT NULL AND TRIM(email)<>'';
UPDATE user SET email=NULL WHERE email IS NOT NULL AND TRIM(email)='';
UPDATE user duplicate_user
JOIN user oldest_user
  ON oldest_user.id<duplicate_user.id
 AND oldest_user.email=duplicate_user.email
SET duplicate_user.email=NULL,duplicate_user.email_verified_at=NULL;

SET @ddl=(SELECT IF(COUNT(*)=0,'CREATE UNIQUE INDEX uk_user_email ON user(email)','SELECT 1') FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='user' AND index_name='uk_user_email'); PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

-- The old gesture recovery flow is intentionally retired. Columns remain for
-- rolling-deployment compatibility, but no secret or reset token is retained.
UPDATE user SET gesture_pattern=NULL,password_reset_token=NULL,password_reset_expire=NULL;
