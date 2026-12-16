import { Spin } from 'antd';
import { Suspense, lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { ROUTE_PATH } from '@/constants/route';
import { ChatPage } from '@/pages/ChatPage';
import { DataImportPage } from '@/pages/DataImportPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { SharedConversationPage } from '@/pages/SharedConversationPage';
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
    // ChatPage 作为布局常驻组件，/、/chat、/chat/:id 之间切换时不会重新挂载，
    // 从而保证“首条消息创建会话后立即流式输出”不中断。
    path: ROUTE_PATH.root,
    element: (
      <RequireAuth>
        <ChatPage />
      </RequireAuth>
    ),
    children: [{ index: true }, { path: 'chat' }, { path: 'chat/:conversationId' }],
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
    path: ROUTE_PATH.dataImport,
    element: (
      <RequireAuth>
        <DataImportPage />
      </RequireAuth>
    ),
  },
  {
    path: ROUTE_PATH.shareDetail,
    element: <SharedConversationPage />,
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
]);
