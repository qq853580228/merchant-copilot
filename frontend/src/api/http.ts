import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosResponse,
  type GenericAbortSignal,
  type InternalAxiosRequestConfig,
} from 'axios';
import { toast } from '@/utils/toast';
import { useAuthStore } from '@/store/auth';
import { markBackendReady, isBackendReady } from '@/api/warmup';
import { API_BASE_URL, API_PATH, REQUEST } from '@/constants/api';
import { BUSINESS_CODE, HTTP_STATUS } from '@/constants/http';
import { ROUTE_PATH } from '@/constants/route';
import type { ApiResponse } from '@/types/api';

type Config = InternalAxiosRequestConfig & {
  requestKey?: string;
  /** 标记该请求已因 401 重放过一次，防止刷新无效时死循环 */
  _retry?: boolean;
  /** 静默请求：失败不弹错误提示（供后台轮询等可恢复场景使用） */
  silent?: boolean;
};

/** 同 requestKey 未完成的请求控制器：新请求进来会先 abort 旧请求，解决竞态 */
const pendingControllers = new Map<string, AbortController>();

/**
 * 可重试错误的提示延迟：覆盖 React Query 的一次重试（首次间隔 3s）+ 请求耗时，
 * 重试成功就撤销提示，避免“重试还没结束就先报错”。
 */
const RETRY_GRACE = 5_000;
/** 待确认的可重试故障提示：按请求地址合并，期间同地址请求成功即取消 */
const pendingFailureToasts = new Map<string, number>();

function scheduleFailureToast(url: string, message: string): void {
  const pending = pendingFailureToasts.get(url);
  if (pending !== undefined) window.clearTimeout(pending);
  const timer = window.setTimeout(() => {
    pendingFailureToasts.delete(url);
    toast.error(message);
  }, RETRY_GRACE);
  pendingFailureToasts.set(url, timer);
}

function cancelFailureToast(url: string): void {
  const pending = pendingFailureToasts.get(url);
  if (pending === undefined) return;
  window.clearTimeout(pending);
  pendingFailureToasts.delete(url);
}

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

/**
 * 判断是否为可重试的瞬时错误：仅网络断开/超时与网关错误(502/503/504)。
 * 500 多为确定性服务端错误，429 为服务端主动限流，均不自动重试，避免加重后端负担。
 * 供 React Query 统一控制查询重试，axios 层不再自动重试。
 */
export function isRetryableError(error: unknown): boolean {
  const axiosError = error as AxiosError | undefined;
  if (!axiosError || !axiosError.response) return true; // 网络错误 / 超时
  const status = axiosError.response.status;
  return (
    status === HTTP_STATUS.BAD_GATEWAY
    || status === HTTP_STATUS.SERVICE_UNAVAILABLE
    || status === HTTP_STATUS.GATEWAY_TIMEOUT
  );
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
        ApiResponse<{ accessToken: string; refreshToken: string }>
      >(API_PATH.refresh, { refreshToken });
      // 后端返回统一信封（§1.9），unwrap 解出 data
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

/** 认证/凭证入口：401 表示凭证错误而非登录过期，不触发 token 刷新与跳转 */
const AUTH_ENDPOINTS = new Set<string>([
  API_PATH.login,
  API_PATH.register,
  API_PATH.captcha,
  API_PATH.refresh,
  API_PATH.password,
]);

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

  // 3. 冷启动期延长超时：后端未确认可用时等待实例唤醒，而不是按常规超时判失败
  if (!isBackendReady()) {
    config.timeout = Math.max(config.timeout ?? 0, REQUEST.WAKE_TIMEOUT);
  }

  // 4. 并发控制
  await semaphore.acquire();
  return config;
});

http.interceptors.response.use(
  (response: AxiosResponse) => {
    const config = response.config as Config;
    // 收到任何响应即说明后端已唤醒，冷启动提示可收起
    markBackendReady();
    semaphore.release();
    if (config.requestKey) pendingControllers.delete(config.requestKey);
    // 同一接口这次成功了（含 React Query 重试成功），撤掉上次失败安排的提示
    cancelFailureToast(config.url ?? '');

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
    // 只要有响应（含 4xx/5xx）就说明后端已唤醒
    if (error.response) markBackendReady();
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

    // 401 且非认证/凭证入口（登录/注册/验证码/刷新/改密）→ 无感刷新后重放
    // 这些接口本身的 401 属于凭证错误，不能走刷新，否则会吞掉“用户名或密码错误”“旧密码错误”
    const isAuthEndpoint = AUTH_ENDPOINTS.has(config.url ?? '');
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

    // 失败不自动重试：由 React Query 按策略统一退避重试，避免 axios 与查询层叠加放大请求
    // silent 请求（后台轮询）失败不打扰用户，由调用方自行降级处理
    // 登录接口的失败提示由登录页按 code 分支，拦截器不再重复 toast
    // 可重试错误（网络断开/超时/502/503/504）延后提示：React Query 会先重试，
    // 成功则撤销提示，仍失败才提示一次，避免“每次失败都弹”造成连弹刷屏
    if (!config.silent && config.url !== API_PATH.login) {
      const message = extractErrorMessage(error);
      if (isRetryableError(error)) scheduleFailureToast(config.url ?? '', message);
      else toast.error(message);
    }
    return Promise.reject(error);
  },
);

/** 统一解包：只认 { code, data } 信封，非信封响应视为协议错误 */
export function unwrap<T>(response: AxiosResponse<T | ApiResponse<T>>): T {
  const data = response.data;
  if (
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    'code' in data &&
    'data' in data
  ) {
    return (data as ApiResponse<T>).data as T;
  }
  throw new Error('响应缺少统一信封');
}
