ALTER TABLE ai_conversation
    ADD COLUMN IF NOT EXISTS share_token VARCHAR(64) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uk_conversation_share_token ON ai_conversation (share_token);
