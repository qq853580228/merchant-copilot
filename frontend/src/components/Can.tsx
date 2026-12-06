import type { ReactNode } from 'react';
import { useAuthStore } from '@/store/auth';

interface CanProps {
  /** 需要的权限编码（与后端 sys_permission.code 对齐，'*' 表示通配） */
  permission: string;
  /** 无权限时渲染的内容，默认不渲染 */
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * 按钮/区块级权限组件：当前用户拥有 permission 时渲染 children，否则渲染 fallback。
 * 订阅 permissions 以保证登录态变化后能正确重渲染。
 */
export function Can({ permission, fallback = null, children }: CanProps) {
  useAuthStore((state) => state.user?.permissions);
  const allowed = useAuthStore.getState().hasPermission(permission);
  return allowed ? <>{children}</> : <>{fallback}</>;
}
