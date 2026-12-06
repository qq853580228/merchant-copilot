import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';

/** 登录守卫：未登录访问受保护路由时跳转登录页 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  if (!accessToken) {
    return <Navigate to={ROUTE_PATH.login} replace />;
  }
  return <>{children}</>;
}

/** 已登录用户访问登录页时直接回到首页 */
export function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  if (accessToken) {
    return <Navigate to={ROUTE_PATH.root} replace />;
  }
  return <>{children}</>;
}
