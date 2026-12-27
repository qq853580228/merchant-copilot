-- 幂等加列：生成失败的用户提示文案随助手消息持久化，刷新/重进会话后仍展示具体原因（同 V18 模式）
ALTER TABLE ai_message
    ADD COLUMN IF NOT EXISTS error_message VARCHAR(255) NULL;
COMMENT ON COLUMN ai_message.error_message IS '生成失败的用户提示文案';
