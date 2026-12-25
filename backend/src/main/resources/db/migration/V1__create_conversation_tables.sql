CREATE TABLE IF NOT EXISTS ai_conversation (
    id VARCHAR(36) NOT NULL,
    owner_id VARCHAR(64) NOT NULL,
    title VARCHAR(100) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL,
    updated_at TIMESTAMP(6) NOT NULL,
    PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_conversation_owner_updated ON ai_conversation (owner_id, updated_at);

CREATE TABLE IF NOT EXISTS ai_message (
    id VARCHAR(36) NOT NULL,
    conversation_id VARCHAR(36) NOT NULL,
    message_role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    message_status VARCHAR(16) NOT NULL,
    model VARCHAR(128) NULL,
    created_at TIMESTAMP(6) NOT NULL,
    duration_ms BIGINT NULL,
    ttft_ms BIGINT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_message_conversation FOREIGN KEY (conversation_id)
        REFERENCES ai_conversation (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_message_conversation_created ON ai_message (conversation_id, created_at);
