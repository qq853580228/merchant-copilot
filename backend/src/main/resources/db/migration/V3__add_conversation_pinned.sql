ALTER TABLE ai_conversation
    ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_conversation_owner_pinned_updated ON ai_conversation (owner_id, pinned, updated_at);
