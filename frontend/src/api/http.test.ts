// @vitest-environment jsdom
// http.ts 依赖 antd 静态 message 与 window.location，需在 jsdom 下运行
import axios, { type AxiosResponse } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, isRetryableError, plainHttp, unwrap } from './http';
import { API_PATH } from '@/constants/api';

// 用 vi.hoisted 避免 vi.mock 工厂在变量声明前引用导致 TDZ
const auth = vi.hoisted(() => ({
  accessToken: null as string | null,
  refreshToken: null as string | null,
  // 真实 store 的 setTokens 会写回 state，重放请求需读到新 token，故 mock 同时更新内存
  setTokens: vi.fn((accessToken: string, refreshToken: string) => {
    auth.accessToken = accessToken;
    auth.refreshToken = refreshToken;
  }),
  clearAuth: vi.fn(() => {
    auth.accessToken = null;
    auth.refreshToken = null;
  }),
}));

vi.mock('@/store/auth', () => ({
  useAuthStore: {
    getState: () => auth,
    setState: (patch: Partial<typeof auth>) => Object.assign(auth, patch),
  },
}));

vi.mock('antd', () => ({
  message: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

let mock: MockAdapter;
let mockPlain: MockAdapter;

beforeEach(() => {
  mock = new MockAdapter(http);
  mockPlain = new MockAdapter(plainHttp);
  // 停在登录页路径，避免 401 分支调用 window.location.assign 触发 jsdom 未实现导航
  window.history.pushState({}, '', '/login');
  auth.accessToken = null;
  auth.refreshToken = null;
  auth.setTokens.mockClear();
  auth.clearAuth.mockClear();
});

afterEach(() => {
  mock.restore();
  mockPlain.restore();
});

function resp<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>;
}

describe('unwrap', () => {
  it('解包 { code, data } 信封', () => {
    expect(unwrap(resp({ code: 0, data: { id: 1 }, message: 'ok' }))).toEqual({ id: 1 });
  });

  it('非信封裸对象视为协议错误', () => {
    expect(() => unwrap(resp({ id: 1 }))).toThrow('响应缺少统一信封');
  });

  it('非信封裸数组视为协议错误', () => {
    expect(() => unwrap(resp([1, 2, 3]))).toThrow('响应缺少统一信封');
  });

  it('信封内为数组时也正确解包', () => {
    expect(unwrap(resp({ code: 0, data: [1, 2], message: 'ok' }))).toEqual([1, 2]);
  });
});

describe('失败不自动重试（交由 React Query 统一控制）', () => {
  it('GET 遇到 500 不自动重试，仅发起一次请求', async () => {
    mock.onGet('/api/retry').replyOnce(500);
    await expect(http.get('/api/retry')).rejects.toBeDefined();
    expect(mock.history.get).toHaveLength(1);
  });

  it('POST 遇到 500 不自动重试，仅发起一次请求', async () => {
    mock.onPost('/api/mutate').replyOnce(500);
    await expect(http.post('/api/mutate', {})).rejects.toBeDefined();
    expect(mock.history.post).toHaveLength(1);
  });

  it('isRetryableError：网络错误与 502/503/504 可重试，500/429 及其它不重试', () => {
    expect(isRetryableError(undefined)).toBe(true);
    expect(isRetryableError(null)).toBe(true);
    expect(isRetryableError({})).toBe(true);
    expect(isRetryableError({ response: { status: 502 } })).toBe(true);
    expect(isRetryableError({ response: { status: 503 } })).toBe(true);
    expect(isRetryableError({ response: { status: 504 } })).toBe(true);
    expect(isRetryableError({ response: { status: 500 } })).toBe(false);
    expect(isRetryableError({ response: { status: 429 } })).toBe(false);
    expect(isRetryableError({ response: { status: 404 } })).toBe(false);
  });
});

describe('竞态取消（同 requestKey）', () => {
  it('同 key 的新请求会 abort 旧请求', async () => {
    mock.onGet('/api/race').reply(200, { winner: 'b' });

    const oldReq = http
      .get('/api/race', { requestKey: 'race' })
      .then(() => 'ok', (err) => err);
    const newReq = http.get('/api/race', { requestKey: 'race' });

    const [oldResult, newResult] = await Promise.all([oldReq, newReq]);
    expect(axios.isCancel(oldResult)).toBe(true);
    expect(newResult.data).toEqual({ winner: 'b' });
  });
});

describe('401 无感刷新 + 重放', () => {
  it('首次 401 触发 refresh（统一信封）并用新 token 重放成功', async () => {
    auth.accessToken = 'old-token';
    auth.refreshToken = 'refresh-1';
    mock.onGet('/api/protected').replyOnce(401).onGet('/api/protected').reply(200, 'ok');
    // 后端返回统一信封 { code, data, message }（§1.9）
    mockPlain.onPost(API_PATH.refresh).reply(200, {
      code: 200,
      data: { accessToken: 'new-token', refreshToken: 'refresh-2' },
      message: 'ok',
    });

    const res = await http.get('/api/protected');
    expect(res.data).toBe('ok');
    expect(auth.setTokens).toHaveBeenCalledWith('new-token', 'refresh-2');
    const secondReq = mock.history.get[1] as unknown as { headers: { Authorization?: string } };
    expect(secondReq.headers.Authorization).toBe('Bearer new-token');
  });

  it('refresh 后重放仍 401：_retry 守卫阻止死循环，仅刷新一次', async () => {
    auth.accessToken = 'old-token';
    auth.refreshToken = 'refresh-1';
    mock.onGet('/api/protected').reply(401);
    mockPlain.onPost(API_PATH.refresh).reply(200, {
      code: 200,
      data: { accessToken: 'new-token', refreshToken: 'refresh-2' },
      message: 'ok',
    });

    await expect(http.get('/api/protected')).rejects.toBeDefined();
    expect(mockPlain.history.post).toHaveLength(1);
    expect(mock.history.get).toHaveLength(2);
    expect(auth.clearAuth).toHaveBeenCalledTimes(1);
  });

  it('没有 refreshToken 时直接清理登录态，不调用刷新', async () => {
    auth.accessToken = 'expired';
    auth.refreshToken = null;
    mock.onGet('/api/protected').reply(401);

    await expect(http.get('/api/protected')).rejects.toBeDefined();
    expect(mockPlain.history.post).toHaveLength(0);
    expect(auth.clearAuth).toHaveBeenCalledTimes(1);
  });
});

describe('凭证类接口的 401 不触发刷新', () => {
  it('修改密码返回 401（旧密码错误）时不刷新、不清理登录态、不重放', async () => {
    auth.accessToken = 'valid-token';
    auth.refreshToken = 'refresh-1';
    mock.onPut(API_PATH.password).reply(401, { code: 401, message: '旧密码错误' });

    await expect(http.put(API_PATH.password, {})).rejects.toBeDefined();
    expect(mockPlain.history.post).toHaveLength(0);
    expect(auth.clearAuth).not.toHaveBeenCalled();
    expect(mock.history.put).toHaveLength(1);
  });
});

describe('并发信号量', () => {
  it('同时发起的请求数不超过 MAX_CONCURRENCY', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    mock.onGet('/api/sem').reply(() => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return new Promise((resolve) =>
        setTimeout(() => {
          inFlight -= 1;
          resolve([200, { ok: 1 }]);
        }, 10),
      );
    });

    await Promise.all(Array.from({ length: 12 }, () => http.get('/api/sem')));
    expect(maxInFlight).toBeLessThanOrEqual(6);
  });
});
