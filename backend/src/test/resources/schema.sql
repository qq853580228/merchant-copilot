CREATE TABLE ai_conversation (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    owner_id VARCHAR(64) NOT NULL,
    title VARCHAR(100) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL
);
CREATE INDEX idx_conversation_owner_updated ON ai_conversation (owner_id, updated_at);

CREATE TABLE ai_message (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    conversation_id VARCHAR(36) NOT NULL,
    message_role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    message_status VARCHAR(16) NOT NULL,
    model VARCHAR(128),
    created_at DATETIME(6) NOT NULL,
    duration_ms BIGINT,
    ttft_ms BIGINT,
    CONSTRAINT fk_message_conversation FOREIGN KEY (conversation_id)
        REFERENCES ai_conversation (id) ON DELETE CASCADE
);
CREATE INDEX idx_message_conversation_created ON ai_message (conversation_id, created_at);

-- 鉴权相关表（H2 测试用，保持与 init.sql 对齐，去掉 MySQL 专属语法）
CREATE TABLE sys_user (
    id BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(64) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    nickname VARCHAR(64),
    avatar VARCHAR(255),
    phone VARCHAR(32),
    email VARCHAR(128),
    status TINYINT DEFAULT 1,
    last_login_at DATETIME,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    deleted TINYINT DEFAULT 0,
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
