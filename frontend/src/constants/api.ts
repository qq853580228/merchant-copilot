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

  analyticsSummary: (days: number) => `/api/analytics/summary?days=${days}`,
  analyticsTrend: (days: number) => `/api/analytics/trend?days=${days}`,
  analyticsStores: (days: number, limit: number) =>
    `/api/analytics/stores?days=${days}&limit=${limit}`,
  analyticsProducts: (days: number, limit: number) =>
    `/api/analytics/products?days=${days}&limit=${limit}`,
  analyticsRegions: (days: number) => `/api/analytics/regions?days=${days}`,
} as const;

/** 竞态取消用的请求 key：同 key 的新请求会取消未完成的旧请求 */
export const REQUEST_KEY = {
  conversations: 'conversations',
  messages: (id: string) => `messages:${id}`,
  analyticsSummary: 'analytics:summary',
  analyticsTrend: 'analytics:trend',
  analyticsStores: 'analytics:stores',
  analyticsProducts: 'analytics:products',
  analyticsRegions: 'analytics:regions',
} as const;
