import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { STORAGE_KEY } from '@/constants/storage';
import type { User } from '@/types/auth';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setUser: (user: User) => void;
  clearAuth: () => void;
  isAuthenticated: () => boolean;
  hasPermission: (permission: string) => boolean;
}

/**
 * 认证状态：accessToken / refreshToken / user 持久化到 localStorage。
 * 请求层与路由守卫都从这里读取，保证单一数据源。
 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),
      setUser: (user) => set({ user }),
      clearAuth: () => set({ accessToken: null, refreshToken: null, user: null }),
      isAuthenticated: () => Boolean(get().accessToken),
      hasPermission: (permission) => {
        const perms = get().user?.permissions;
        if (!perms || perms.length === 0) return false;
        if (perms.includes('*')) return true;
        return perms.includes(permission);
      },
    }),
    {
      name: STORAGE_KEY.AUTH,
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        user: state.user,
      }),
    },
  ),
);
