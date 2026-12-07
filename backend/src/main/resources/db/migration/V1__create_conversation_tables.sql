CREATE TABLE IF NOT EXISTS ai_conversation (
    id VARCHAR(36) NOT NULL,
    owner_id VARCHAR(64) NOT NULL,
    title VARCHAR(100) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_conversation_owner_updated (owner_id, updated_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS ai_message (
    id VARCHAR(36) NOT NULL,
    conversation_id VARCHAR(36) NOT NULL,
    message_role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    message_status VARCHAR(16) NOT NULL,
    model VARCHAR(128) NULL,
    created_at DATETIME(6) NOT NULL,
    duration_ms BIGINT NULL,
    ttft_ms BIGINT NULL,
    PRIMARY KEY (id),
    INDEX idx_message_conversation_created (conversation_id, created_at),
    CONSTRAINT fk_message_conversation FOREIGN KEY (conversation_id)
        REFERENCES ai_conversation (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
