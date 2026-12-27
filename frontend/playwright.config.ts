import { defineConfig, devices } from '@playwright/test';

/**
 * E2E：本地前端 + 本地后端。
 * 前置条件：后端已在 http://localhost:8080 以 dev profile 启动
 *（application-dev.yml：图形验证码固定 6666，seed 账号 admin / 666666，需 PostgreSQL、Ollama 就绪）。
 * 前端 dev server 由本配置自动拉起，已在运行则直接复用。
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // 共用同一后端与测试账号，串行执行避免登录态互相干扰
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
