-- T2.5 RAG 知识库租户隔离：rag_document 增加 merchant_id
-- MySQL 对 NOT NULL DEFAULT 列自动回填存量行，存量文档归属商户 1
ALTER TABLE rag_document
    ADD COLUMN merchant_id BIGINT NOT NULL DEFAULT 1 COMMENT '商户ID(租户隔离)' AFTER id,
    ADD INDEX idx_merchant_id (merchant_id);
