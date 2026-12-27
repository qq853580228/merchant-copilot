import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * 线上后端只读冒烟测试配置：直连部署实例，不 mock。
 * 与默认 `vite.config.ts` 的 test 配置隔离，`npm test` 不会跑到这些用例。
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    // node 环境：axios 走 HTTP 适配器，不受浏览器 CORS 限制
    environment: 'node',
    include: ['src/**/*.integration.test.ts'],
    env: {
      INTEGRATION_API_BASE_URL: process.env.INTEGRATION_API_BASE_URL ?? '',
      INTEGRATION_ACCESS_TOKEN: process.env.INTEGRATION_ACCESS_TOKEN ?? '',
    },
    // Render 免费实例冷启动可能明显超过默认 5s
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
