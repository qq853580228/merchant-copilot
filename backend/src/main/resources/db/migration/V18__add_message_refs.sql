-- 幂等加列：RAG 引用随助手消息持久化，刷新/分享后仍可回看（同 V7 模式）
ALTER TABLE ai_message
    ADD COLUMN IF NOT EXISTS rag_refs TEXT NULL;
COMMENT ON COLUMN ai_message.rag_refs IS 'RAG 引用 JSON（来源文档+原文片段）';
