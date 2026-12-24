-- 修复 Data too long for column 'reasoning'：
-- 存量库该列可能是旧版 VARCHAR（V7 幂等守卫只判断列存在、不判断类型，会跳过），
-- 或 TEXT 上限 64KB 被长思考文本击穿，统一升为 MEDIUMTEXT（16MB）
SET @alter_reasoning := (
    SELECT IF(data_type <> 'mediumtext',
        'ALTER TABLE ai_message MODIFY COLUMN reasoning MEDIUMTEXT NULL COMMENT ''思考过程文本''',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ai_message'
      AND COLUMN_NAME = 'reasoning'
);
PREPARE stmt FROM @alter_reasoning;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
