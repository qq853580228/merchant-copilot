import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { STORAGE_KEY } from '@/constants/storage';

interface ConversationStatusState {
  /**
   * 服务端仍在生成回答的会话 id（含本地已软断开的后台生成）：
   * 侧边栏操作按钮展示转圈。持久化，刷新页面后转圈不丢失，
   * 由轮询检测到终态后摘除。
   */
  generatingIds: string[];
  /**
   * 生成完成但用户尚未查看的会话 id：侧边栏展示未读红点。
   * 只在生成完成后写入（生成中不亮），持久化，进入会话即清除。
   */
  unreadIds: string[];
  /** 生成开始（发送/续接）时调用 */
  markGenerating: (id: string) => void;
  /** 生成到达终态或会话被删除时调用，摘除转圈 */
  clearGenerating: (id: string) => void;
  /** 生成完成且用户不在该会话时调用，亮红点 */
  markUnread: (id: string) => void;
  /** 用户进入会话查看时调用，熄灭红点 */
  markRead: (id: string) => void;
  /** 清空全部状态：退出登录时调用 */
  clear: () => void;
}

function addId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids : [...ids, id];
}

function removeId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : ids;
}

/**
 * 会话生成中/未读状态：持久化到 localStorage，刷新页面后转圈与红点不丢失。
 * 与 react-query 缓存分离——ChatPage 在跳转看板时会卸载，状态需独立于组件生命周期。
 */
export const useConversationStatusStore = create<ConversationStatusState>()(
  persist(
    (set) => ({
      generatingIds: [],
      unreadIds: [],
      markGenerating: (id) => set((state) => ({ generatingIds: addId(state.generatingIds, id) })),
      clearGenerating: (id) =>
        set((state) => ({ generatingIds: removeId(state.generatingIds, id) })),
      markUnread: (id) => set((state) => ({ unreadIds: addId(state.unreadIds, id) })),
      markRead: (id) => set((state) => ({ unreadIds: removeId(state.unreadIds, id) })),
      clear: () => set({ generatingIds: [], unreadIds: [] }),
    }),
    {
      name: STORAGE_KEY.CONVERSATION_STATUS,
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
