/** 接口地址、请求配置与请求去重 key */

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export const REQUEST = {
  DEFAULT_TIMEOUT: 15_000,
  MAX_CONCURRENCY: 6,
  MAX_RETRY: 2,
  RETRY_BASE_DELAY: 300,
  RETRY_MAX_DELAY: 5_000,
} as const;

export const API_PATH = {
  conversations: '/api/conversations',
  conversation: (id: string) => `/api/conversations/${encodeURIComponent(id)}`,
  messages: (id: string) => `/api/conversations/${encodeURIComponent(id)}/messages`,
  streamMessage: (id: string) =>
    `/api/conversations/${encodeURIComponent(id)}/messages/stream`,

  login: '/api/auth/login',
  register: '/api/auth/register',
  refresh: '/api/auth/refresh',
  logout: '/api/auth/logout',
  me: '/api/auth/me',
  captcha: '/api/auth/captcha',
} as const;

/** 竞态取消用的请求 key：同 key 的新请求会取消未完成的旧请求 */
export const REQUEST_KEY = {
  conversations: 'conversations',
  messages: (id: string) => `messages:${id}`,
} as const;
