-- V9: 多租户地基（T0.1，设计冻结见 docs/PRODUCT_PLAN.md 1.1 / 1.3）
--   1) 新表 sys_merchant(id, name, status, created_at)
--   2) sys_user 与全部 biz_* 表增加 merchant_id
--   3) 存量数据回填 merchant_id = 1（演示商户）
--   4) 播种演示商户 sys_merchant(id=1, name='演示商户')
-- 幂等说明：
--   - 全新 compose 库由 sql/init.sql 先建表（新版可能已含 merchant_id），本迁移按列存在性跳过；
--   - 仅 Flyway 的空库没有 sys_*/biz_* 表（V1~V8 只建 ai_*），按表存在性跳过，保持可完整回放；
--   - MySQL 不支持 ADD COLUMN IF NOT EXISTS，沿用 V7 的 information_schema + PREPARE 模式；
--   - biz_* 加列带 DEFAULT 1 以回填存量行，回填完成后 DROP DEFAULT，与冻结结构（NOT NULL 无默认）对齐。

-- 1. 商户表
CREATE TABLE IF NOT EXISTS sys_merchant (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '商户ID',
    name       VARCHAR(128)     NOT NULL                COMMENT '商户名称',
    status     TINYINT          NOT NULL DEFAULT 1      COMMENT '状态 1=启用 0=禁用',
    created_at DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_merchant_status (status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '商户表';

-- 播种演示商户（1.3；init.sql 与 db/local/schema.sql 同步播种，INSERT IGNORE 幂等）
INSERT IGNORE INTO sys_merchant (id, name, status) VALUES (1, '演示商户', 1);

-- 2. sys_user 加 merchant_id（NULL = 平台管理员，见 1.1）
SET @add := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE sys_user ADD COLUMN merchant_id BIGINT UNSIGNED DEFAULT NULL COMMENT ''商户ID NULL=平台管理员''',
        'SELECT 1')
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'sys_user'
      AND NOT EXISTS (
          SELECT 1 FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'sys_user'
            AND COLUMN_NAME = 'merchant_id')
);
PREPARE stmt FROM @add;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. biz_* 加 merchant_id（NOT NULL，见 1.1；加列带 DEFAULT 1 即完成存量回填）
SET @add := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_store ADD COLUMN merchant_id BIGINT UNSIGNED NOT NULL DEFAULT 1 COMMENT ''商户ID''',
        'SELECT 1')
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_store'
      AND NOT EXISTS (
          SELECT 1 FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'biz_store'
            AND COLUMN_NAME = 'merchant_id')
);
PREPARE stmt FROM @add;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_product ADD COLUMN merchant_id BIGINT UNSIGNED NOT NULL DEFAULT 1 COMMENT ''商户ID''',
        'SELECT 1')
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_product'
      AND NOT EXISTS (
          SELECT 1 FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'biz_product'
            AND COLUMN_NAME = 'merchant_id')
);
PREPARE stmt FROM @add;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_sales_daily ADD COLUMN merchant_id BIGINT UNSIGNED NOT NULL DEFAULT 1 COMMENT ''商户ID''',
        'SELECT 1')
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_sales_daily'
      AND NOT EXISTS (
          SELECT 1 FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'biz_sales_daily'
            AND COLUMN_NAME = 'merchant_id')
);
PREPARE stmt FROM @add;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_order ADD COLUMN merchant_id BIGINT UNSIGNED NOT NULL DEFAULT 1 COMMENT ''商户ID''',
        'SELECT 1')
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_order'
      AND NOT EXISTS (
          SELECT 1 FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'biz_order'
            AND COLUMN_NAME = 'merchant_id')
);
PREPARE stmt FROM @add;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_order_item ADD COLUMN merchant_id BIGINT UNSIGNED NOT NULL DEFAULT 1 COMMENT ''商户ID''',
        'SELECT 1')
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_order_item'
      AND NOT EXISTS (
          SELECT 1 FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'biz_order_item'
            AND COLUMN_NAME = 'merchant_id')
);
PREPARE stmt FROM @add;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 4. sys_user 存量回填 = 1（仅 NULL 才更新，保留未来平台管理员为 NULL 的语义）
SET @backfill := (
    SELECT IF(COUNT(*) = 1,
        'UPDATE sys_user SET merchant_id = 1 WHERE merchant_id IS NULL',
        'SELECT 1')
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'sys_user'
);
PREPARE stmt FROM @backfill;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 5. 去掉 biz_* 加列时的临时 DEFAULT，与冻结结构对齐（防止未来插入漏传时静默落入商户 1）
SET @drop := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_store ALTER COLUMN merchant_id DROP DEFAULT',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_store'
      AND COLUMN_NAME = 'merchant_id'
      AND COLUMN_DEFAULT IS NOT NULL
);
PREPARE stmt FROM @drop;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @drop := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_product ALTER COLUMN merchant_id DROP DEFAULT',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_product'
      AND COLUMN_NAME = 'merchant_id'
      AND COLUMN_DEFAULT IS NOT NULL
);
PREPARE stmt FROM @drop;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @drop := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_sales_daily ALTER COLUMN merchant_id DROP DEFAULT',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_sales_daily'
      AND COLUMN_NAME = 'merchant_id'
      AND COLUMN_DEFAULT IS NOT NULL
);
PREPARE stmt FROM @drop;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @drop := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_order ALTER COLUMN merchant_id DROP DEFAULT',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_order'
      AND COLUMN_NAME = 'merchant_id'
      AND COLUMN_DEFAULT IS NOT NULL
);
PREPARE stmt FROM @drop;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @drop := (
    SELECT IF(COUNT(*) = 1,
        'ALTER TABLE biz_order_item ALTER COLUMN merchant_id DROP DEFAULT',
        'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'biz_order_item'
      AND COLUMN_NAME = 'merchant_id'
      AND COLUMN_DEFAULT IS NOT NULL
);
PREPARE stmt FROM @drop;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
