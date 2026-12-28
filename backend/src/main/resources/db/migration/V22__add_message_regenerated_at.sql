-- 原地重新生成仍按 created_at 排序和分页，单独记录最近一次生成时间用于展示
ALTER TABLE ai_message
    ADD COLUMN IF NOT EXISTS regenerated_at TIMESTAMP(6) NULL;
COMMENT ON COLUMN ai_message.regenerated_at IS '最近一次重新生成时间';
