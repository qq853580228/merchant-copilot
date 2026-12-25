ALTER TABLE ai_message
    ADD COLUMN IF NOT EXISTS deleted SMALLINT NOT NULL DEFAULT 0;
COMMENT ON COLUMN ai_message.deleted IS '是否已被用户删除（软删除，用于对话内展示删除痕迹）';
