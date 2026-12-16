-- 幂等加列：存量库可能已通过 init.sql 补过该列，MySQL 不支持 ADD COLUMN IF NOT EXISTS，
-- 用 information_schema 判断后再执行
SET @add_reasoning := (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE ai_message ADD COLUMN reasoning TEXT NULL COMMENT ''思考过程文本''',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ai_message'
      AND COLUMN_NAME = 'reasoning'
);
PREPARE stmt FROM @add_reasoning;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
