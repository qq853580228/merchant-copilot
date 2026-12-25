-- T2.5 RAG 知识库租户隔离：rag_document 增加 merchant_id
-- 加列带 DEFAULT 1，PostgreSQL 会自动回填存量行，存量文档归属商户 1
ALTER TABLE IF EXISTS rag_document
    ADD COLUMN IF NOT EXISTS merchant_id BIGINT NOT NULL DEFAULT 1;

-- rag_document 可能尚未建表（仅 Flyway 的空库），列注释与索引创建放在存在性判断内
DO $$
BEGIN
    IF to_regclass('rag_document') IS NOT NULL THEN
        COMMENT ON COLUMN rag_document.merchant_id IS '商户ID(租户隔离)';
        CREATE INDEX IF NOT EXISTS idx_merchant_id ON rag_document (merchant_id);
    END IF;
END $$;
