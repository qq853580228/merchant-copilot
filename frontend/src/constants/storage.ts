/** localStorage / 持久化相关 key 与配置 */

export const STORAGE_KEY = {
  AUTH: 'mc_auth',
  THEME: 'mc_theme',
  ACTIVE_CONVERSATION: 'mc_active_conversation',
  /** 会话生成中/未读状态：刷新页面后转圈与红点不丢失 */
  CONVERSATION_STATUS: 'mc_conversation_status',
} as const;

/** accessToken 到期前提前刷新的缓冲时间（毫秒） */
export const TOKEN_EXPIRE_BUFFER_MS = 60 * 1000;
