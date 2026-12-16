-- V10: Excel 导入批次表（T0.4，设计冻结见 docs/PRODUCT_PLAN.md 1.2）
-- 与 sql/init.sql 中的同名表保持一致；两处均为 CREATE TABLE IF NOT EXISTS，可完整回放：
--   - 全新 compose 库由 sql/init.sql 先建表，本迁移幂等跳过；
--   - 仅 Flyway 的空库由本迁移建表。
CREATE TABLE IF NOT EXISTS biz_import_batch (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    merchant_id BIGINT UNSIGNED NOT NULL                COMMENT '商户ID',
    filename    VARCHAR(255)    NOT NULL                COMMENT '上传文件名',
    inserted    INT             NOT NULL DEFAULT 0      COMMENT '成功入库行数',
    error_count INT             NOT NULL DEFAULT 0      COMMENT '错误行数',
    errors_json TEXT            DEFAULT NULL            COMMENT '错误明细 JSON [{row,reason}]',
    created_by  BIGINT UNSIGNED DEFAULT NULL            COMMENT '操作用户ID',
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_import_merchant_created (merchant_id, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = 'Excel 导入批次表';
