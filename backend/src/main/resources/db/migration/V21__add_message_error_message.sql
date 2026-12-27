-- 幂等加列：生成失败的用户提示文案随助手消息持久化，刷新/重进会话后仍展示具体原因（同 V18 模式）
SET @add_error_message := (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE ai_message ADD COLUMN error_message VARCHAR(255) NULL COMMENT ''生成失败的用户提示文案''',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ai_message'
      AND COLUMN_NAME = 'error_message'
);
PREPARE stmt FROM @add_error_message;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
