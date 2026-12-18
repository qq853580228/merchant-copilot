import { Spin } from 'antd';
import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, createBrowserRouter } from 'react-router-dom';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';
import { AlertPage } from '@/pages/AlertPage';
import { ChatPage } from '@/pages/ChatPage';
import { DataImportPage } from '@/pages/DataImportPage';
import { KnowledgePage } from '@/pages/KnowledgePage';
import { KnowledgeDocPreviewPage } from '@/pages/KnowledgeDocPreviewPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { SharedConversationPage } from '@/pages/SharedConversationPage';
import { RedirectIfAuthed, RequireAuth } from './guards';

// 看板依赖 ECharts，按路由懒加载以缩减首屏体积
const AnalyticsPage = lazy(() =>
  import('@/pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })),
);
const UsersPage = lazy(() =>
  import('@/pages/admin/UsersPage').then((module) => ({ default: module.UsersPage })),
);
const AuditLogPage = lazy(() =>
  import('@/pages/admin/AuditLogPage').then((module) => ({ default: module.AuditLogPage })),
);

/** 权限守卫：无 sys_user 权限时回首页（对应后端 @PreAuthorize("hasAuthority('sys_user')")） */
function RequirePermission({ permission, children }: { permission: string; children: ReactNode }) {
  const hasPermission = useAuthStore((state) => state.hasPermission);
  if (!hasPermission(permission)) {
    return <Navigate to={ROUTE_PATH.root} replace />;
  }
  return <>{children}</>;
}

/** 看板懒加载占位：铺满 chat-panel 内容区（基础布局内不再是整视口） */
const pageLoadingFallback = (
  <div style={{ display: 'grid', height: '100%', placeItems: 'center', background: '#f6f5f1' }}>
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
    // ChatPage 作为基础布局常驻组件（顶栏/侧边栏/上下文栏）：对话、看板、导入之间
    // 切换时不会重新挂载，保证“首条消息创建会话后立即流式输出”与后台生成不中断；
    // 非对话子页面由 ChatPage 经 Outlet 渲染在内容区，会话标题（context-copy）不显示
    path: ROUTE_PATH.root,
    element: (
      <RequireAuth>
        <ChatPage />
      </RequireAuth>
    ),
    children: [
      // / 默认落地到 /chat（对话是产品首页）
      { index: true, element: <Navigate to={ROUTE_PATH.chat} replace /> },
      // element={null}：内容由 ChatPage 按路由自行渲染，仅用于声明分支（并消除空叶子路由告警）
      { path: 'chat', element: null },
      { path: 'chat/:conversationId', element: null },
      {
        path: 'analytics',
        element: (
          <Suspense fallback={pageLoadingFallback}>
            <AnalyticsPage />
          </Suspense>
        ),
      },
      { path: 'import', element: <DataImportPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'alerts', element: <AlertPage /> },
      { path: 'knowledge', element: <KnowledgePage /> },
      { path: 'knowledge/doc/:id', element: <KnowledgeDocPreviewPage /> },
      {
        path: 'admin/users',
        element: (
          <RequirePermission permission="sys_user">
            <Suspense fallback={pageLoadingFallback}>
              <UsersPage />
            </Suspense>
          </RequirePermission>
        ),
      },
      {
        path: 'admin/audit-logs',
        element: (
          <RequirePermission permission="sys_user">
            <Suspense fallback={pageLoadingFallback}>
              <AuditLogPage />
            </Suspense>
          </RequirePermission>
        ),
      },
    ],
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
