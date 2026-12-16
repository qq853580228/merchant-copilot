-- 消息反馈表：存量库可能已由 init.sql 建过，幂等兜底；
-- 仅走 Flyway 的空库此前缺这张表（V1~V7 未创建）
CREATE TABLE IF NOT EXISTS ai_message_feedback (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    message_id VARCHAR(36)     NOT NULL                COMMENT '消息ID',
    user_id    BIGINT UNSIGNED NOT NULL                COMMENT '用户ID',
    rating     TINYINT         NOT NULL                COMMENT '评分 1=赞 -1=踩',
    comment    VARCHAR(500)    DEFAULT NULL            COMMENT '反馈备注',
    created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_message_user (message_id, user_id),
    KEY idx_feedback_user (user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = 'AI 消息反馈表';

-- 举报表：消息级（AI 回答 / 用户消息）与会话级共用；
-- 分享页允许匿名举报，user_id 可空
CREATE TABLE IF NOT EXISTS ai_report (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    target_type VARCHAR(16)     NOT NULL                COMMENT '举报对象 MESSAGE / CONVERSATION',
    target_id   VARCHAR(36)     NOT NULL                COMMENT '目标消息或会话ID',
    category    VARCHAR(64)     NOT NULL                COMMENT '举报分类',
    detail      VARCHAR(500)    DEFAULT NULL            COMMENT '补充描述',
    user_id     BIGINT UNSIGNED DEFAULT NULL            COMMENT '举报人ID，匿名分享页为空',
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    PRIMARY KEY (id),
    KEY idx_report_target (target_type, target_id),
    KEY idx_report_user (user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '用户举报表';
