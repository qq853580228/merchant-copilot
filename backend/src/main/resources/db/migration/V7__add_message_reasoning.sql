-- 幂等加列：存量库可能已通过 init.sql 补过该列。
-- PostgreSQL 原生支持 ADD COLUMN IF NOT EXISTS（替代原 MySQL information_schema + PREPARE 写法）
ALTER TABLE ai_message
    ADD COLUMN IF NOT EXISTS reasoning TEXT NULL;
COMMENT ON COLUMN ai_message.reasoning IS '思考过程文本';
