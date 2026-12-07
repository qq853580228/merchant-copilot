ALTER TABLE ai_conversation
    ADD COLUMN pinned TINYINT(1) NOT NULL DEFAULT 0;

CREATE INDEX idx_conversation_owner_pinned_updated ON ai_conversation (owner_id, pinned, updated_at);
