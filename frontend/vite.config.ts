import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

const buildVersion = Date.now().toString();

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'generate-build-version',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ version: buildVersion }),
        });
      },
    },
  ],
  define: {
    __APP_BUILD_VERSION__: JSON.stringify(buildVersion),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      // 冷启动唤醒探测：本地开发同样代理健康检查
      '/actuator': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // 函数式分包：按依赖来源拆分，配合路由懒加载让 echarts 仅在看板页加载
        // 注意：一律用 node_modules/ 前缀匹配，避免工作区路径（含 /react/）误命中
        manualChunks(id) {
          const marker = 'node_modules/';
          const index = id.indexOf(marker);
          if (index === -1) return undefined;
          const pkgPath = id.slice(index + marker.length);
          if (/^(echarts|zrender)(\/|$)/.test(pkgPath)) return 'echarts';
          if (/^(@ant-design\/|antd\/|rc-)/.test(pkgPath)) return 'antd';
          if (/^@tanstack\//.test(pkgPath)) return 'query';
          if (/^zustand\//.test(pkgPath)) return 'state';
          if (
            /^(react-markdown\/|remark-|rehype-|highlight\.js\/|mdast-|hast-|micromark|unified\/|vfile|unist-)/.test(
              pkgPath,
            )
          )
            return 'markdown';
          if (/^(react\/|react-dom\/|react-router|scheduler\/)/.test(pkgPath)) return 'react';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    // antd + jsdom 单用例渲染耗时较长（低配机器 10~20s），放宽默认超时避免误报
    testTimeout: 30000,
    include: ['src/**/*.test.{ts,tsx}'],
    // 直连线上后端的冒烟用例单独跑：npm run test:integration
    exclude: [...configDefaults.exclude, 'src/**/*.integration.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
    env: {
      // 测试环境关闭演示登录，使登录页渲染真实验证码分支（与生产一致）
      VITE_DEMO_AUTH: 'false',
    },
  },
});
