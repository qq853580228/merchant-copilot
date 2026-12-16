import { useState, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { deleteConversation, updateConversation } from '@/api/client';
import { ROUTE_PATH } from '@/constants/route';
import { useConversationStatusStore } from '@/store/conversationStatus';
import { conversationsKey, messagesKey } from './messages';
import { toast } from '@/utils/toast';

interface UseConversationActionsOptions {
  activeId: string | null;
  /** 停止当前会话的流式生成（删除当前会话时调用） */
  stopStreaming: () => void;
  /** 清空输入框与附件（新建/删除当前会话时调用） */
  resetComposer: () => void;
  /** 收起移动端抽屉 */
  closeDrawer: () => void;
  /** 新建进行中标志：创建会话期间忽略重复点击 */
  creatingConversationRef: RefObject<boolean>;
}

/**
 * 会话列表操作（从 ChatPage 抽出，行为与原实现一致）：
 * 选择/新建/删除/重命名/置顶；删除时同步清理查询缓存与生成/未读状态。
 */
export function useConversationActions({
  activeId,
  stopStreaming,
  resetComposer,
  closeDrawer,
  creatingConversationRef,
}: UseConversationActionsOptions) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function handleSelectConversation(id: string) {
    closeDrawer();
    if (id === activeId) return;
    navigate(ROUTE_PATH.conversation(id));
  }

  function handleCreateConversation() {
    if (creatingConversationRef.current) return;
    // 不主动停止生成：离开会话由 useChatStream 软断开，服务端继续后台生成并标记未读
    resetComposer();
    closeDrawer();
    navigate(ROUTE_PATH.chat);
  }

  async function handleDeleteConversation(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await deleteConversation(id);
      queryClient.removeQueries({ queryKey: messagesKey(id), exact: true });
      // 被删除的会话不再展示转圈与未读红点
      useConversationStatusStore.getState().clearGenerating(id);
      useConversationStatusStore.getState().markRead(id);
      if (id === activeId) {
        stopStreaming();
        resetComposer();
        navigate(ROUTE_PATH.chat, { replace: true });
      }
      await queryClient.invalidateQueries({ queryKey: conversationsKey });
      toast.success('会话已删除');
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRenameConversation(id: string, title: string): Promise<boolean> {
    const trimmed = title.trim();
    if (!trimmed) {
      toast.warning('标题不能为空');
      return false;
    }
    try {
      await updateConversation(id, { title: trimmed });
      await queryClient.invalidateQueries({ queryKey: conversationsKey });
      toast.success('会话已重命名');
      return true;
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
      return false;
    }
  }

  async function handleTogglePin(id: string, pinned: boolean) {
    try {
      await updateConversation(id, { pinned });
      await queryClient.invalidateQueries({ queryKey: conversationsKey });
      toast.success(pinned ? '会话已置顶' : '已取消置顶');
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    }
  }

  return {
    deletingId,
    handleSelectConversation,
    handleCreateConversation,
    handleDeleteConversation,
    handleRenameConversation,
    handleTogglePin,
  };
}
