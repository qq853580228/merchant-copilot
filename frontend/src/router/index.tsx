import { Spin } from 'antd';
import { Suspense, lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { ROUTE_PATH } from '@/constants/route';
import { ChatPage } from '@/pages/ChatPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { RedirectIfAuthed, RequireAuth } from './guards';

// 看板依赖 ECharts，按路由懒加载以缩减首屏体积
const AnalyticsPage = lazy(() =>
  import('@/pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })),
);

const pageLoadingFallback = (
  <div style={{ display: 'grid', height: '100vh', placeItems: 'center', background: '#f6f5f1' }}>
    <Spin size="large" />
  </div>
);

export const router = createBrowserRouter([
  {
    path: ROUTE_PATH.login,
    element: (
      <RedirectIfAuthed>
        <LoginPage />
      </RedirectIfAuthed>
    ),
  },
  {
    path: ROUTE_PATH.register,
    element: (
      <RedirectIfAuthed>
        <RegisterPage />
      </RedirectIfAuthed>
    ),
  },
  {
    path: ROUTE_PATH.root,
    element: (
      <RequireAuth>
        <ChatPage />
      </RequireAuth>
    ),
  },
  {
    path: ROUTE_PATH.analytics,
    element: (
      <RequireAuth>
        <Suspense fallback={pageLoadingFallback}>
          <AnalyticsPage />
        </Suspense>
      </RequireAuth>
    ),
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
]);
