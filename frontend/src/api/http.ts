import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosResponse,
  type GenericAbortSignal,
  type InternalAxiosRequestConfig,
} from 'axios';
import { toast } from '@/utils/toast';import { useAuthStore } from '@/store/auth';
import { API_BASE_URL, API_PATH, REQUEST } from '@/constants/api';
import {
  BUSINESS_CODE,
  HTTP_STATUS,
  IDEMPOTENT_METHODS,
  RETRYABLE_STATUS,
} from '@/constants/http';
import { ROUTE_PATH } from '@/constants/route';
import type { ApiResponse } from '@/types/api';

type Config = InternalAxiosRequestConfig & {
  requestKey?: string;
  retry?: number;
  retryCount?: number;
  /** 标记该请求已因 401 重放过一次，防止刷新无效时死循环 */
  _retry?: boolean;
};

/** 同 requestKey 未完成的请求控制器：新请求进来会先 abort 旧请求，解决竞态 */
const pendingControllers = new Map<string, AbortController>();

function cancelByKey(key: string): void {
  const controller = pendingControllers.get(key);
  if (controller) {
    controller.abort();
    pendingControllers.delete(key);
  }
}

/** 合并多个 AbortSignal：任一触发即取消，用于同时支持竞态取消与组件卸载取消 */
function combineSignals(...signals: Array<GenericAbortSignal | undefined>): AbortSignal {
  const controller = new AbortController();
  for (const signal of signals) {
    if (!signal) continue;
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener?.('abort', () => controller.abort(), { once: true });
  }
  return controller.signal;
}

/** 并发控制信号量：超过 MAX_CONCURRENCY 的请求排队等待 */
class Semaphore {
  private active = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(private readonly max: number) {}

  acquire(): Promise<void> {
    if (this.active < this.max) {
      this.active += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.waiters.push(resolve);
    });
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.waiters.shift();
    if (next) {
      this.active += 1;
      next();
    }
  }
}

const semaphore = new Semaphore(REQUEST.MAX_CONCURRENCY);

function isIdempotent(config: Config): boolean {
  return IDEMPOTENT_METHODS.has((config.method || 'get').toLowerCase());
}

function shouldRetry(error: AxiosError, config: Config): boolean {
  const max = config.retry ?? (isIdempotent(config) ? REQUEST.MAX_RETRY : 0);
  if ((config.retryCount ?? 0) >= max) return false;
  // 网络错误 / 超时 → 可重试
  if (!error.response || error.code === 'ECONNABORTED') return max > 0;
  return RETRYABLE_STATUS.has(error.response.status);
}

function backoffDelay(retryCount: number): number {
  const exponential = Math.min(
    REQUEST.RETRY_BASE_DELAY * 2 ** (retryCount - 1),
    REQUEST.RETRY_MAX_DELAY,
  );
  // Equal Jitter：一半固定、一半随机，既保证最小等待，又避免多个客户端同一时刻集中重试
  return Math.round(exponential * 0.5 + Math.random() * exponential * 0.5);
}

function extractErrorMessage(error: AxiosError): string {
  const data = error.response?.data as { message?: string } | undefined;
  if (data?.message) return data.message;
  if (error.response) return `请求失败（HTTP ${error.response.status}），请稍后重试。`;
  return '网络连接失败，请检查网络或服务状态后重试。';
}

/** 无感刷新 token：并发 401 只触发一次刷新，其余请求排队等结果 */
let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return null;

  refreshPromise = (async () => {
    try {
      const response = await plainHttp.post<
        { accessToken: string; refreshToken: string } | ApiResponse<{ accessToken: string; refreshToken: string }>
      >(API_PATH.refresh, { refreshToken });
      // 后端 auth 返回裸 DTO（无信封），用 unwrap 兼容裸数据与 { code, data } 两种形态
      const payload = unwrap<{ accessToken: string; refreshToken: string } | null>(response);
      if (!payload?.accessToken) throw new Error('invalid refresh response');
      useAuthStore.getState().setTokens(payload.accessToken, payload.refreshToken);
      return payload.accessToken;
    } catch {
      useAuthStore.getState().clearAuth();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/** 不带拦截器的实例，专用于刷新 token，避免拦截器递归 */
export const plainHttp: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST.DEFAULT_TIMEOUT,
  headers: { 'Content-Type': 'application/json' },
});

/** 带完整拦截器的业务实例 */
export const http: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST.DEFAULT_TIMEOUT,
  headers: { 'Content-Type': 'application/json' },
});

http.interceptors.request.use(async (config: Config) => {
  // 调用方传入的 signal（如 React Query 卸载取消）先暂存，再与竞态控制器合并
  const callerSignal = config.signal;
  // 1. 竞态取消：同 key 的旧请求先 abort
  if (config.requestKey) {
    cancelByKey(config.requestKey);
    const controller = new AbortController();
    config.signal = combineSignals(callerSignal, controller.signal);
    pendingControllers.set(config.requestKey, controller);
  } else if (callerSignal) {
    // 无 requestKey 时也要透传调用方 signal，保证卸载能取消普通请求
    config.signal = callerSignal;
  }

  // 2. 注入 token
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  // 3. 并发控制
  await semaphore.acquire();
  return config;
});

http.interceptors.response.use(
  (response: AxiosResponse) => {
    const config = response.config as Config;
    semaphore.release();
    if (config.requestKey) pendingControllers.delete(config.requestKey);

    // 统一业务码：仅当响应体是信封结构时校验 code，原始数组/对象直接透传
    const body = response.data as ApiResponse<unknown> | undefined;
    if (body && typeof body === 'object' && typeof body.code === 'number') {
      if (body.code !== BUSINESS_CODE.SUCCESS) {
        const error = new AxiosError(
          body.message || '请求失败',
          'BUSINESS_ERROR',
          response.config,
          response.request,
          response,
        );
        return Promise.reject(error);
      }
    }
    return response;
  },
  async (error: AxiosError) => {
    const config = error.config as Config | undefined;
    if (config) {
      semaphore.release();
      if (config.requestKey) pendingControllers.delete(config.requestKey);
    }

    // 主动取消的请求不提示、不重试
    if (axios.isCancel(error)) {
      return Promise.reject(error);
    }

    if (!config) {
      return Promise.reject(error);
    }

    // 401 且非认证入口（登录/注册/验证码/刷新）→ 无感刷新后重放
    // 认证入口本身返回 401 属于凭证错误，不能走刷新，否则会吞掉“用户名或密码错误”
    const isAuthEndpoint =
      config.url === API_PATH.login ||
      config.url === API_PATH.register ||
      config.url === API_PATH.captcha ||
      config.url === API_PATH.refresh;
    if (error.response?.status === HTTP_STATUS.UNAUTHORIZED && !isAuthEndpoint) {
      // 已重放过一次仍 401：刷新无效，不再循环，直接清理登录态并跳登录
      if (config._retry) {
        useAuthStore.getState().clearAuth();
        if (window.location.pathname !== ROUTE_PATH.login) {
          toast.error('登录已过期，请重新登录');
          window.location.assign(ROUTE_PATH.login);
        }
        return Promise.reject(error);
      }
      config._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        config.headers.Authorization = `Bearer ${newToken}`;
        return http.request(config);
      }
      // 刷新失败 → 清理登录态并跳转登录页
      useAuthStore.getState().clearAuth();
      if (window.location.pathname !== ROUTE_PATH.login) {
        toast.error('登录已过期，请重新登录');
        window.location.assign(ROUTE_PATH.login);
      }
      return Promise.reject(error);
    }

    // 失败重试：指数退避
    if (shouldRetry(error, config)) {
      const retryCount = (config.retryCount ?? 0) + 1;
      config.retryCount = retryCount;
      await new Promise((resolve) => setTimeout(resolve, backoffDelay(retryCount)));
      return http.request(config);
    }

    toast.error(extractErrorMessage(error));
    return Promise.reject(error);
  },
);

/** 统一解包：兼容 { code, data } 信封与直接返回数据体两种后端风格 */
export function unwrap<T>(response: AxiosResponse<T | ApiResponse<T>>): T {
  const data = response.data;
  if (
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    'code' in data &&
    'data' in data
  ) {
    return (data as ApiResponse<T>).data;
  }
  return data as T;
}
