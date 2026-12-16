import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfigProvider, App as AntApp } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ToastBridge } from '@/components/ToastBridge';
import { isRetryableError } from '@/api/http';
import { router } from '@/router';
import { themeConfig } from '@/theme';
import './styles/index.css';
import './styles/share.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 仅对网络断开/超时与网关错误(502/503/504)重试 1 次；500、429 不重试
      retry: (failureCount, error) => failureCount < 1 && isRetryableError(error),
      // 重试间隔拉长：首次 3s 起指数退避，避免短时间内密集重发
      retryDelay: (attempt) => Math.min(3_000 * 2 ** attempt, 15_000),
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ConfigProvider locale={zhCN} theme={themeConfig}>
          <AntApp>
            <ToastBridge />
            <RouterProvider router={router} />
          </AntApp>
        </ConfigProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
