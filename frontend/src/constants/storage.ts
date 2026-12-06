/** localStorage / 持久化相关 key 与配置 */

export const STORAGE_KEY = {
  AUTH: 'mc_auth',
  THEME: 'mc_theme',
  ACTIVE_CONVERSATION: 'mc_active_conversation',
} as const;

/** accessToken 到期前提前刷新的缓冲时间（毫秒） */
export const TOKEN_EXPIRE_BUFFER_MS = 60 * 1000;
