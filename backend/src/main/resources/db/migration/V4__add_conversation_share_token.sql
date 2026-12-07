ALTER TABLE ai_conversation
    ADD COLUMN share_token VARCHAR(64) NULL;

CREATE UNIQUE INDEX uk_conversation_share_token ON ai_conversation (share_token);
