import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createConversationShare, disableConversationShare } from '@/api/client';
import { ROUTE_PATH } from '@/constants/route';
import { conversationsKey } from './messages';
import { toast } from '@/utils/toast';

interface UseShareLinkOptions {
  activeId: string | null;
  /** 当前会话是否已开启链接分享（来自会话列表的 shared 字段） */
  shared: boolean;
  /** 分享生成中标志：与 useMessageSelection 共享，避免并发分享操作 */
  sharing: boolean;
  setSharing: (value: boolean) => void;
}

/**
 * 会话链接分享（从 ChatPage 抽出，行为与原实现一致）：
 * 生成/复用分享令牌、开关分享状态、复制链接；勾选分享由 useMessageSelection 负责。
 */
export function useShareLink({ activeId, shared, sharing, setSharing }: UseShareLinkOptions) {
  const queryClient = useQueryClient();
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareEnabled, setShareEnabled] = useState(false);

  // 会话切换或分享状态变化时，同步详情页的「分享」勾选状态
  useEffect(() => {
    setShareEnabled(Boolean(shared));
  }, [activeId, shared]);

  /** 分享开关同步回调：引用保持稳定，是分享勾选回调的依赖 */
  const handleShareEnabled = useCallback(() => setShareEnabled(true), []);

  /** 最近会话「更多」菜单：分享指定会话为链接 */
  async function handleShareConversationFromList(conversationId: string) {
    if (sharing) return;
    setSharing(true);
    try {
      const { token } = await createConversationShare(conversationId);
      setShareUrl(`${window.location.origin}${ROUTE_PATH.share(token)}`);
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch {
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } finally {
      setSharing(false);
    }
  }

  /** 详情页勾选开关：开启生成/复用链接，关闭后链接立即失效 */
  async function handleToggleShare(checked: boolean) {
    if (!activeId || sharing) return;
    setSharing(true);
    try {
      if (checked) {
        const { token } = await createConversationShare(activeId);
        setShareUrl(`${window.location.origin}${ROUTE_PATH.share(token)}`);
        setShareEnabled(true);
      } else {
        await disableConversationShare(activeId);
        setShareUrl(null);
        setShareEnabled(false);
        toast.success('已关闭链接分享');
      }
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch {
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } finally {
      setSharing(false);
    }
  }

  async function handleCopyShareUrl() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('链接已复制');
    } catch {
      toast.error('复制失败，请手动选择链接复制');
    }
  }

  function closeShareUrl() {
    setShareUrl(null);
  }

  return {
    shareUrl,
    shareEnabled,
    handleShareEnabled,
    handleShareConversationFromList,
    handleToggleShare,
    handleCopyShareUrl,
    closeShareUrl,
  };
}
