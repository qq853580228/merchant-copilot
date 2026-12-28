-- 原地重新生成仍按 created_at 排序和分页，单独记录最近一次生成时间用于展示
SET @add_regenerated_at := (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE ai_message ADD COLUMN regenerated_at DATETIME(6) NULL COMMENT ''最近一次重新生成时间''',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ai_message'
      AND COLUMN_NAME = 'regenerated_at'
);
PREPARE stmt FROM @add_regenerated_at;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
