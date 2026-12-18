-- 幂等加列：RAG 引用随助手消息持久化，刷新/分享后仍可回看（同 V7 模式）
SET @add_rag_refs := (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE ai_message ADD COLUMN rag_refs TEXT NULL COMMENT ''RAG 引用 JSON（来源文档+原文片段）''',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ai_message'
      AND COLUMN_NAME = 'rag_refs'
);
PREPARE stmt FROM @add_rag_refs;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
