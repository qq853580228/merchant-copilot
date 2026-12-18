-- V11: 告警规则与站内通知表（T2.1，设计冻结见 docs/PRODUCT_PLAN.md 1.5）
-- 与 sql/init.sql 中的同名表保持一致；两处均为 CREATE TABLE IF NOT EXISTS，可完整回放：
--   - 全新 compose 库由 sql/init.sql 先建表，本迁移幂等跳过；
--   - 仅 Flyway 的空库由本迁移建表。
CREATE TABLE IF NOT EXISTS biz_alert_rule (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    merchant_id BIGINT UNSIGNED NOT NULL                COMMENT '商户ID',
    metric      VARCHAR(32)     NOT NULL                COMMENT '指标：summary|trend',
    threshold   DECIMAL(14,2)   NOT NULL                COMMENT '阈值',
    direction   VARCHAR(8)      NOT NULL                COMMENT '方向：lt|gt',
    enabled     TINYINT         NOT NULL DEFAULT 1      COMMENT '是否启用 1/0',
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_alert_rule_merchant (merchant_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '告警规则表';

CREATE TABLE IF NOT EXISTS biz_notification (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    merchant_id BIGINT UNSIGNED NOT NULL                COMMENT '商户ID',
    title       VARCHAR(255)    NOT NULL                COMMENT '通知标题',
    body        VARCHAR(1024)   NOT NULL                COMMENT '通知内容',
    `read`      TINYINT         NOT NULL DEFAULT 0      COMMENT '已读 1/0',
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_notification_merchant_read (merchant_id, `read`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '站内通知表';
