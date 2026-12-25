-- 修复 Data too long for column 'reasoning'：
-- MySQL 需要把 TEXT 升级为 MEDIUMTEXT（16MB）；PostgreSQL 的 TEXT 本身无长度上限，
-- 这里统一 ALTER 为 TEXT，同时兼容存量库中旧的 VARCHAR 定义（幂等）。
ALTER TABLE IF EXISTS ai_message
    ALTER COLUMN reasoning TYPE TEXT;
COMMENT ON COLUMN ai_message.reasoning IS '思考过程文本';
