/**
 * 线上后端只读冒烟测试：直连部署实例，不做任何 mock。
 * 不属于默认用例集（vite.config.ts 的 test.exclude 已排除），单独执行：
 *   npm run test:integration
 *
 * 环境变量：
 *   INTEGRATION_API_BASE_URL  覆盖后端地址，默认 https://merchant-copilot-ll4j.onrender.com
 *   INTEGRATION_ACCESS_TOKEN  线上登录后从 localStorage 取的 access token；
 *                             提供后额外校验需要登录的只读接口，否则自动跳过
 */
import axios from 'axios';
import { describe, expect, it } from 'vitest';
import { API_PATH } from '@/constants/api';
import type { AiModelsResponse, ConversationPage } from '@/types';

interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
}

const BASE_URL =
  import.meta.env.INTEGRATION_API_BASE_URL || 'https://merchant-copilot-ll4j.onrender.com';
const ACCESS_TOKEN = import.meta.env.INTEGRATION_ACCESS_TOKEN || undefined;
const AUTH_HEADERS = { Authorization: `Bearer ${ACCESS_TOKEN}` };

/** validateStatus 放行 4xx：用例直接断言状态码，而不是让 axios 抛错 */
const api = axios.create({
  baseURL: BASE_URL,
  timeout: 90_000,
  validateStatus: () => true,
});

describe(`线上后端只读冒烟（${BASE_URL}）`, () => {
  it('验证码接口可公开访问', async () => {
    const res = await api.get<ApiEnvelope<{ captchaId: string; image: string }>>(API_PATH.captcha);

    expect(res.status).toBe(200);
    expect(res.data.code).toBe(200);
    expect(res.data.data.captchaId).toMatch(/^[0-9a-f]{32}$/);
    expect(res.data.data.image).toMatch(/^data:image\/png;base64,/);
  });

  it('未登录访问受保护接口返回 401', async () => {
    const res = await api.get<ApiEnvelope<null>>(API_PATH.aiModels);

    expect(res.status).toBe(401);
    expect(res.data.code).toBe(401);
  });

  it.skipIf(!ACCESS_TOKEN)('带 token 读取 AI 模型列表', async () => {
    const res = await api.get<ApiEnvelope<AiModelsResponse>>(API_PATH.aiModels, {
      headers: AUTH_HEADERS,
    });

    expect(res.status).toBe(200);
    expect(res.data.code).toBe(200);
    expect(res.data.data.provider).toBeTruthy();
    expect(res.data.data.defaultModel).toBeTruthy();
    expect(res.data.data.models.length).toBeGreaterThan(0);
  });

  it.skipIf(!ACCESS_TOKEN)('带 token 读取会话列表', async () => {
    const res = await api.get<ApiEnvelope<ConversationPage>>(API_PATH.conversations, {
      headers: AUTH_HEADERS,
      params: { page: 0, size: 1 },
    });

    expect(res.status).toBe(200);
    expect(res.data.code).toBe(200);
    expect(Array.isArray(res.data.data.items)).toBe(true);
    expect(typeof res.data.data.total).toBe('number');
  });

  it.skipIf(!ACCESS_TOKEN)('带 token 读取看板汇总', async () => {
    const res = await api.get<ApiEnvelope<Record<string, unknown>>>(
      API_PATH.analyticsSummary(7),
      { headers: AUTH_HEADERS },
    );

    expect(res.status).toBe(200);
    expect(res.data.code).toBe(200);
    expect(res.data.data).not.toBeNull();
  });
});
