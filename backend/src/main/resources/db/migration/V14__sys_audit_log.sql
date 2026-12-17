-- T3.2 审计日志：登录/导入/改密操作留痕
CREATE TABLE sys_audit_log (
    id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    merchant_id BIGINT       NULL COMMENT '商户 ID（平台级操作为 NULL）',
    user_id     BIGINT       NULL COMMENT '操作用户 ID',
    username    VARCHAR(64)  NULL COMMENT '用户名（登录失败时仅有用户名）',
    action      VARCHAR(32)  NOT NULL COMMENT '动作：LOGIN/LOGIN_FAILED/CHANGE_PASSWORD/IMPORT',
    detail      VARCHAR(512) NULL COMMENT '明细',
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_audit_merchant_created (merchant_id, created_at)
);
