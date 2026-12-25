-- 幂等加列：工具调用轨迹随助手消息持久化，刷新/分享后仍可回看（同 V18 模式）
ALTER TABLE ai_message
    ADD COLUMN IF NOT EXISTS tool_calls TEXT NULL;
COMMENT ON COLUMN ai_message.tool_calls IS '工具调用轨迹 JSON（name/status/error 数组）';
