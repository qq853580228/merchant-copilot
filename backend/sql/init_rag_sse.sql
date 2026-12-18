-- =============================================
-- init_rag_sse.sql
-- 对应实体: StreamTask(sse_stream_task), RagDocument(rag_document), RagChunk(rag_chunk)
-- =============================================

DROP TABLE IF EXISTS sse_stream_task;
CREATE TABLE sse_stream_task (
    id bigint NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    conversation_id varchar(36) NOT NULL COMMENT '会话ID(与 ai_conversation.id 对齐, UUID)',
    status varchar(20) NOT NULL COMMENT '任务状态:PENDING/COMPLETED/CANCELLED',
    buffer text NOT NULL COMMENT '缓冲区内容(未推送的SSE片段JSON)',
    create_time datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    deleted tinyint NOT NULL DEFAULT '0' COMMENT '逻辑删除 0未删除 1已删除',
    PRIMARY KEY (id),
    KEY idx_conversation_id (conversation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='SSE流式任务表';


DROP TABLE IF EXISTS rag_document;
CREATE TABLE rag_document (
    id bigint NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    merchant_id bigint NOT NULL DEFAULT '1' COMMENT '商户ID(租户隔离)',
    source_path varchar(500) NOT NULL COMMENT '文档存储路径',
    create_time datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    deleted tinyint NOT NULL DEFAULT '0' COMMENT '逻辑删除 0未删除 1已删除',
    PRIMARY KEY (id),
    KEY idx_merchant_id (merchant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='RAG文档表';


DROP TABLE IF EXISTS rag_chunk;
CREATE TABLE rag_chunk (
    id bigint NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    document_id bigint NOT NULL COMMENT '文档ID',
    content text NOT NULL COMMENT '文本内容',
    chunk_index int NOT NULL COMMENT '分块序号',
    create_time datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    deleted tinyint NOT NULL DEFAULT '0' COMMENT '逻辑删除 0未删除 1已删除',
    PRIMARY KEY (id),
    KEY idx_document_id (document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='RAG分块表';