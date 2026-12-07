ALTER TABLE ai_message
    ADD COLUMN deleted TINYINT NOT NULL DEFAULT 0 COMMENT '是否已被用户删除（软删除，用于对话内展示删除痕迹）';
