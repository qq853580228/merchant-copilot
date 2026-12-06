/** HTTP 状态码与重试策略相关常量 */

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
  GATEWAY_TIMEOUT: 504,
} as const;

/** 命中这些状态码时允许指数退避重试（仅幂等请求） */
export const RETRYABLE_STATUS = new Set<number>([
  HTTP_STATUS.TOO_MANY_REQUESTS,
  HTTP_STATUS.INTERNAL_SERVER_ERROR,
  HTTP_STATUS.BAD_GATEWAY,
  HTTP_STATUS.SERVICE_UNAVAILABLE,
  HTTP_STATUS.GATEWAY_TIMEOUT,
]);

/** 幂等方法：默认对这些方法开启失败重试 */
export const IDEMPOTENT_METHODS = new Set<string>([
  'get',
  'head',
  'options',
  'put',
  'delete',
]);

/** 后端统一业务码（与后端约定） */
export const BUSINESS_CODE = {
  SUCCESS: 0,
  UNAUTHORIZED: 401,
  TOKEN_EXPIRED: 4011,
  REFRESH_EXPIRED: 4012,
  FORBIDDEN: 403,
} as const;
