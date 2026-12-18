/** 前端路由路径常量 */

export const ROUTE_PATH = {
  root: '/',
  login: '/login',
  register: '/register',
  chat: '/chat',
  chatDetail: '/chat/:conversationId',
  conversation: (id: string) => `/chat/${encodeURIComponent(id)}`,
  analytics: '/analytics',
  dataImport: '/import',
  settings: '/settings',
  alerts: '/alerts',
  knowledge: '/knowledge',
  shareDetail: '/share/:token',
  share: (token: string) => `/share/${encodeURIComponent(token)}`,
  adminUsers: '/admin/users',
  adminAuditLogs: '/admin/audit-logs',
  notFound: '/404',
} as const;
