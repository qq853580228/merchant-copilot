CREATE TABLE ai_conversation (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    owner_id VARCHAR(64) NOT NULL,
    title VARCHAR(100) NOT NULL,
    pinned TINYINT NOT NULL DEFAULT 0,
    share_token VARCHAR(64),
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL
);
CREATE INDEX idx_conversation_owner_pinned_updated ON ai_conversation (owner_id, pinned, updated_at);
CREATE UNIQUE INDEX uk_conversation_share_token ON ai_conversation (share_token);

CREATE TABLE ai_message (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    conversation_id VARCHAR(36) NOT NULL,
    message_role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    message_status VARCHAR(16) NOT NULL,
    model VARCHAR(128),
    created_at DATETIME(6) NOT NULL,
    regenerated_at DATETIME(6),
    duration_ms BIGINT,
    ttft_ms BIGINT,
    reasoning_ms BIGINT,
    reasoning TEXT,
    attachments TEXT,
    rag_refs TEXT,
    tool_calls TEXT,
    error_message VARCHAR(255),
    deleted TINYINT NOT NULL DEFAULT 0,
    CONSTRAINT fk_message_conversation FOREIGN KEY (conversation_id)
        REFERENCES ai_conversation (id) ON DELETE CASCADE
);
CREATE INDEX idx_message_conversation_created ON ai_message (conversation_id, created_at);

-- 消息反馈与举报（与 init.sql / V8 迁移对齐，去掉 MySQL 专属语法）
CREATE TABLE ai_message_feedback (
    id         BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    message_id VARCHAR(36) NOT NULL,
    user_id    BIGINT      NOT NULL,
    rating     TINYINT     NOT NULL,
    comment    VARCHAR(500),
    created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uk_message_user ON ai_message_feedback (message_id, user_id);
CREATE INDEX idx_feedback_user ON ai_message_feedback (user_id);

CREATE TABLE ai_report (
    id          BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    target_type VARCHAR(16) NOT NULL,
    target_id   VARCHAR(36) NOT NULL,
    category    VARCHAR(64) NOT NULL,
    detail      VARCHAR(500),
    user_id     BIGINT,
    created_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_report_target ON ai_report (target_type, target_id);
CREATE INDEX idx_report_user ON ai_report (user_id);

-- 商户表（多租户根表，与 init.sql / V9 对齐，见 PRODUCT_PLAN 1.1；演示商户见 1.3）
CREATE TABLE sys_merchant (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(128) NOT NULL,
    status TINYINT DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO sys_merchant (id, name, status) VALUES (1, '演示商户', 1);

-- 鉴权相关表（H2 测试用，保持与 init.sql 对齐，去掉 MySQL 专属语法）
CREATE TABLE sys_user (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(64) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    nickname VARCHAR(64),
    avatar TEXT,
    phone VARCHAR(32),
    email VARCHAR(128),
    status TINYINT DEFAULT 1,
    last_login_at DATETIME,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    deleted TINYINT DEFAULT 0,
    merchant_id BIGINT,
    CONSTRAINT uk_sys_user_username UNIQUE (username)
);

CREATE TABLE sys_role (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    role_code VARCHAR(64) NOT NULL,
    role_name VARCHAR(64),
    description VARCHAR(255),
    deleted TINYINT DEFAULT 0,
    CONSTRAINT uk_sys_role_code UNIQUE (role_code)
);

CREATE TABLE sys_user_role (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    role_id BIGINT NOT NULL,
    CONSTRAINT uk_sys_user_role UNIQUE (user_id, role_id)
);

CREATE TABLE sys_permission (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    parent_id BIGINT DEFAULT 0,
    permission_code VARCHAR(128) NOT NULL,
    permission_name VARCHAR(64),
    type VARCHAR(16),
    path VARCHAR(255),
    component VARCHAR(255),
    icon VARCHAR(64),
    sort INT DEFAULT 0,
    status TINYINT DEFAULT 1,
    deleted TINYINT DEFAULT 0,
    CONSTRAINT uk_sys_permission_code UNIQUE (permission_code)
);

CREATE TABLE sys_role_permission (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    role_id BIGINT NOT NULL,
    permission_id BIGINT NOT NULL,
    CONSTRAINT uk_sys_role_permission UNIQUE (role_id, permission_id)
);

CREATE TABLE sys_refresh_token (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    token VARCHAR(512) NOT NULL,
    expires_at DATETIME,
    revoked TINYINT DEFAULT 0,
    created_at DATETIME NOT NULL,
    CONSTRAINT uk_sys_refresh_token UNIQUE (token)
);

-- 经营分析看板测试表（精简为查询所需列，H2 兼容；merchant_id 见 PRODUCT_PLAN 1.1）
CREATE TABLE biz_store (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    merchant_id BIGINT NOT NULL,
    store_code VARCHAR(64),
    store_name VARCHAR(128),
    region VARCHAR(64),
    city VARCHAR(64)
);
CREATE TABLE biz_product (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    merchant_id BIGINT NOT NULL,
    sku_code VARCHAR(64),
    product_name VARCHAR(128),
    category VARCHAR(64),
    brand VARCHAR(64),
    price DECIMAL(12,2),
    cost DECIMAL(12,2)
);
CREATE TABLE biz_sales_daily (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    merchant_id BIGINT NOT NULL,
    store_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    sales_date DATE NOT NULL,
    sales_quantity INT NOT NULL,
    sales_amount DECIMAL(14,2) NOT NULL,
    cost_amount DECIMAL(14,2) NOT NULL,
    order_count INT NOT NULL
);

-- Excel 导入批次（T0.4，PRODUCT_PLAN 1.2；与 V10/init.sql 同构，H2 兼容）
CREATE TABLE biz_import_batch (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    merchant_id BIGINT NOT NULL,
    filename VARCHAR(255) NOT NULL,
    inserted INT NOT NULL DEFAULT 0,
    error_count INT NOT NULL DEFAULT 0,
    errors_json TEXT,
    created_by BIGINT,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 告警规则与站内通知（T2.1，PRODUCT_PLAN 1.5；与 V11/init.sql 同构，H2 兼容）
CREATE TABLE biz_alert_rule (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    merchant_id BIGINT NOT NULL,
    metric VARCHAR(32) NOT NULL,
    threshold DECIMAL(14,2) NOT NULL,
    direction VARCHAR(8) NOT NULL,
    enabled TINYINT NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE biz_notification (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    merchant_id BIGINT NOT NULL,
    title VARCHAR(255) NOT NULL,
    body VARCHAR(1024) NOT NULL,
    read TINYINT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 角色 / 权限种子（与 init.sql 编码对齐）：admin 全部、operator 含分析、viewer 不含分析
INSERT INTO sys_role (id, role_code, role_name) VALUES
 (1, 'admin', '超级管理员'),
 (2, 'operator', '运营'),
 (3, 'viewer', '只读用户');
INSERT INTO sys_permission (id, permission_code, permission_name) VALUES
 (1, 'biz_analytics', '经营分析'),
 (2, 'ai_conversation', 'AI 会话'),
 (3, 'ai_assistant', 'AI 助手'),
 (4, 'biz_sales', '门店销售');
INSERT INTO sys_role_permission (role_id, permission_id) VALUES
 (1, 1), (1, 2), (1, 3), (1, 4),
 (2, 1), (2, 2), (2, 4),
 (3, 2);

-- 看板演示数据：全部落在当天，任意 days≥1 窗口都能命中；归属演示商户 1（见 1.3）
INSERT INTO biz_store (id, merchant_id, store_code, store_name, region) VALUES
 (1, 1, 'S001', '旗舰店', '华东'),
 (2, 1, 'S002', '社区店', '华南');
INSERT INTO biz_product (id, merchant_id, product_name, category, price, cost) VALUES
 (1, 1, '拿铁', '咖啡', 20, 8),
 (2, 1, '蛋挞', '烘焙', 6, 2);
INSERT INTO biz_sales_daily (merchant_id, store_id, product_id, sales_date, sales_quantity, sales_amount, cost_amount, order_count) VALUES
 (1, 1, 1, CURRENT_DATE, 10, 200, 80, 8),
 (1, 1, 2, CURRENT_DATE, 20, 120, 40, 15),
 (1, 2, 1, CURRENT_DATE, 5, 100, 40, 4);

-- SSE 断流续传任务（与 backend/sql/init_rag_sse.sql 对齐，去掉 MySQL 专属语法）
CREATE TABLE sse_stream_task (
    id              BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    conversation_id VARCHAR(36) NOT NULL,
    status          VARCHAR(20) NOT NULL,
    buffer          TEXT NOT NULL,
    create_time     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted         TINYINT NOT NULL DEFAULT 0
);
CREATE INDEX idx_sse_conversation ON sse_stream_task (conversation_id);

-- 审计日志（与 V14__sys_audit_log.sql 对齐，去掉 MySQL 专属语法）
CREATE TABLE sys_audit_log (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    merchant_id BIGINT       NULL,
    user_id     BIGINT       NULL,
    username    VARCHAR(64)  NULL,
    action      VARCHAR(32)  NOT NULL,
    detail      VARCHAR(512) NULL,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
);
CREATE INDEX idx_audit_merchant_created ON sys_audit_log (merchant_id, created_at);
