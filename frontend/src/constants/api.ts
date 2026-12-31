/** 接口地址、请求配置与请求去重 key */

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const API_HEALTH_URL = import.meta.env.VITE_HEALTH_URL;

export const REQUEST = {
  DEFAULT_TIMEOUT: 15_000,
  /** 后端冷启动期（Render 免费实例唤醒中）的最长等待，需覆盖实例启动耗时 */
  WAKE_TIMEOUT: 90_000,
  MAX_CONCURRENCY: 6,
} as const;

/** 冷启动唤醒探测：单次探测超时、失败重试间隔与最大尝试次数 */
export const WARMUP = {
  PROBE_TIMEOUT: 90_000,
  RETRY_DELAY: 5_000,
  MAX_ATTEMPTS: 10,
} as const;

export const API_PATH = {
  conversations: '/api/conversations',
  conversation: (id: string) => `/api/conversations/${encodeURIComponent(id)}`,
  messages: (id: string) => `/api/conversations/${encodeURIComponent(id)}/messages`,
  messagePage: (id: string) => `/api/conversations/${encodeURIComponent(id)}/messages/page`,
  streamMessage: (id: string) =>
    `/api/conversations/${encodeURIComponent(id)}/messages/stream`,
  stopMessage: (id: string, messageId: string, generationId?: string) =>
    `/api/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}/stop` +
    (generationId ? `?generationId=${encodeURIComponent(generationId)}` : ''),
  sseResume: (id: string) => `/api/sse/resume?conversationId=${encodeURIComponent(id)}`,
  conversationShare: (id: string) => `/api/conversations/${encodeURIComponent(id)}/share`,
  sharedConversation: (token: string) => `/api/share/${encodeURIComponent(token)}`,

  login: '/api/auth/login',
  register: '/api/auth/register',
  refresh: '/api/auth/refresh',
  logout: '/api/auth/logout',
  me: '/api/auth/me',
  captcha: '/api/auth/captcha',
  password: '/api/auth/password',

  aiModels: '/api/ai/models',
  uploadFile: '/api/uploads/files',

  /** 后端健康检查（已放行匿名访问），用于冷启动唤醒探测 */
  health: API_HEALTH_URL,

  feedback: '/api/feedback',
  report: '/api/report',

  analyticsSummary: (days: number) => `/api/analytics/summary?days=${days}`,
  analyticsTrend: (days: number) => `/api/analytics/trend?days=${days}`,
  analyticsStores: (days: number, limit: number) =>
    `/api/analytics/stores?days=${days}&limit=${limit}`,
  analyticsProducts: (days: number, limit: number) =>
    `/api/analytics/products?days=${days}&limit=${limit}`,
  analyticsRegions: (days: number) => `/api/analytics/regions?days=${days}`,

  importTemplate: '/api/merchant/import/template',
  importFile: '/api/merchant/import',
  imports: '/api/merchant/imports',

  alerts: '/api/merchant/alerts',
  alert: (id: number) => `/api/merchant/alerts/${id}`,
  notifications: '/api/merchant/notifications',
  notificationsReadAll: '/api/merchant/notifications/read-all',
} as const;

/** 竞态取消用的请求 key：同 key 的新请求会取消未完成的旧请求 */
export const REQUEST_KEY = {
  conversations: 'conversations',
  messages: (id: string) => `messages:${id}`,
  aiModels: 'ai:models',
  analyticsSummary: 'analytics:summary',
  analyticsTrend: 'analytics:trend',
  analyticsStores: 'analytics:stores',
  analyticsProducts: 'analytics:products',
  analyticsRegions: 'analytics:regions',
  alerts: 'alerts',
  notifications: 'notifications',
} as const;
