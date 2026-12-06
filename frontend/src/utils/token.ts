import { TOKEN_EXPIRE_BUFFER_MS } from '@/constants/storage';

/** 解析 JWT payload（不校验签名，仅前端用于预判过期） */
export function decodeJwtPayload<T = Record<string, unknown>>(token: string): T | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(''),
    );
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

/** accessToken 是否即将过期（含缓冲） */
export function isTokenExpiringSoon(token: string): boolean {
  const payload = decodeJwtPayload<{ exp?: number }>(token);
  if (!payload?.exp) return false;
  return Date.now() + TOKEN_EXPIRE_BUFFER_MS >= payload.exp * 1000;
}

/** 生成请求头中的 Authorization 值 */
export function buildAuthorizationHeader(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}
