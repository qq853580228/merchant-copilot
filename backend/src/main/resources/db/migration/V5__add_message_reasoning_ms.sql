ALTER TABLE ai_message
    ADD COLUMN reasoning_ms BIGINT NULL COMMENT '思考耗时(毫秒)';
