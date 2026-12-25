-- T3.4: sys_user 补 created_at / updated_at（init.sql 已含；存量迁移库幂等补齐，DEFAULT 回填存量行）
ALTER TABLE IF EXISTS sys_user
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE IF EXISTS sys_user
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 仅 Flyway 的空库没有 sys_user，列注释放在存在性判断内
DO $$
BEGIN
    IF to_regclass('sys_user') IS NOT NULL THEN
        COMMENT ON COLUMN sys_user.created_at IS '创建时间';
        COMMENT ON COLUMN sys_user.updated_at IS '更新时间';
    END IF;
END $$;
