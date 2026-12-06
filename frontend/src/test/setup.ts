import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// node 环境的测试文件没有 DOM，需先守卫再访问 window
if (typeof window !== 'undefined') {
  // jsdom 未实现 matchMedia / ResizeObserver，antd 响应式与部分组件依赖它们
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: ((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as typeof window.matchMedia,
    });
  }

  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  if (!('ResizeObserver' in window)) {
    (window as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver = ResizeObserverStub;
  }
}

// 使用非全局 afterEach 时 RTL 不会自动注册清理，显式清理避免同文件用例间 DOM 累积
afterEach(() => {
  if (typeof document !== 'undefined') cleanup();
});
