-- 幂等加列：工具调用轨迹随助手消息持久化，刷新/分享后仍可回看（同 V18 模式）
SET @add_tool_calls := (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE ai_message ADD COLUMN tool_calls TEXT NULL COMMENT ''工具调用轨迹 JSON（name/status/error 数组）''',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ai_message'
      AND COLUMN_NAME = 'tool_calls'
);
PREPARE stmt FROM @add_tool_calls;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
