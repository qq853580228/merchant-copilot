import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';

/** 权限守卫：无指定权限时回首页 */
export function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const hasPermission = useAuthStore((state) => state.hasPermission);

  if (!hasPermission(permission)) {
    return <Navigate to={ROUTE_PATH.root} replace />;
  }

  return <>{children}</>;
}
