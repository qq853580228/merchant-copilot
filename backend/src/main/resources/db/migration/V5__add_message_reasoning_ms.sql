ALTER TABLE ai_message
    ADD COLUMN IF NOT EXISTS reasoning_ms BIGINT NULL;
COMMENT ON COLUMN ai_message.reasoning_ms IS '思考耗时(毫秒)';
