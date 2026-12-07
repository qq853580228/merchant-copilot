import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, useCallback, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { createConversationShare, deleteConversationMessages } from '@/api/client';
import { ROUTE_PATH } from '@/constants/route';
import type { Message, MessagePage } from '@/types';
import { toast } from '@/utils/toast';
import {
  MAX_SHARE_MESSAGES,
  buildMessageGroups,
  conversationsKey,
  messagesKey,
  type MessageSelectMode,
} from './messages';

interface PendingShareImage {
  url: string;
  blob: Blob;
}

interface UseMessageSelectionParams {
  activeId: string | null;
  messages: Message[];
  /** 过滤掉软删除后的消息，分享/导出只针对仍然可见的内容 */
  visibleMessages: Message[];
  sharing: boolean;
  setSharing: Dispatch<SetStateAction<boolean>>;
  /** 离屏渲染分享内容的容器 */
  exportRef: RefObject<HTMLDivElement>;
  /** 复制分享链接后需要把详情页的分享开关同步为开启 */
  onShareEnabled: () => void;
}

export function useMessageSelection({
  activeId,
  messages,
  visibleMessages,
  sharing,
  setSharing,
  exportRef,
  onShareEnabled,
}: UseMessageSelectionParams) {
  const queryClient = useQueryClient();
  const [selectMode, setSelectMode] = useState<MessageSelectMode | null>(null);
  const [selectedMessageIds, setSelectedMessageIds] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [shareImage, setShareImage] = useState<PendingShareImage | null>(null);

  // 切换会话时退出分享勾选模式并清空选择
  useEffect(() => {
    setSelectMode(null);
    setSelectedMessageIds(new Set());
  }, [activeId]);

  // 关闭预览或重新生成图片时，释放上一张图片的对象 URL
  useEffect(() => {
    const url = shareImage?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [shareImage]);

  const messageGroups = useMemo(() => buildMessageGroups(messages), [messages]);

  /** messageId -> 所属「一问一答」组的全部 id，供列表内联勾选时按组联动 */
  const messageGroupMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const group of messageGroups) {
      for (const id of group.messageIds) map.set(id, group.messageIds);
    }
    return map;
  }, [messageGroups]);

  const allShareMessageIds = useMemo(
    () => visibleMessages.map((item) => item.id),
    [visibleMessages],
  );
  const allShareSelected =
    allShareMessageIds.length > 0 && allShareMessageIds.every((id) => selectedMessageIds.has(id));

  const selectedShareMessages = useMemo(
    () => visibleMessages.filter((item) => selectedMessageIds.has(item.id)),
    [visibleMessages, selectedMessageIds],
  );

  /** 进入勾选模式；分享模式可预选中某组问答（从消息的分享图标进入时） */
  const enterSelectMode = useCallback((mode: MessageSelectMode, preselectedIds?: string[]) => {
    setSelectedMessageIds(new Set(preselectedIds ?? []));
    setSelectMode(mode);
  }, []);

  /** 退出勾选模式并清空已选 */
  const exitSelectMode = useCallback(() => {
    setSelectMode(null);
    setSelectedMessageIds(new Set());
  }, []);

  /** 消息级分享：进入分享勾选模式并自动选中当前消息所在的「一问一答」 */
  const handleShareMessage = useCallback(
    (target: Message) => {
      if (!activeId) return;
      enterSelectMode('share', messageGroupMap.get(target.id) ?? [target.id]);
    },
    [activeId, messageGroupMap, enterSelectMode],
  );

  /** 消息级删除：进入删除勾选模式并自动选中当前消息所在的「一问一答」 */
  const handleDeleteMessage = useCallback(
    (target: Message) => {
      if (!activeId) return;
      enterSelectMode('delete', messageGroupMap.get(target.id) ?? [target.id]);
    },
    [activeId, messageGroupMap, enterSelectMode],
  );

  /**
   * 勾选/取消单条消息。
   * 分享模式：整组原子切换，取消任一项则整组取消；
   * 删除模式：勾选时默认带上整组问答，但允许单独取消问题或答案。
   */
  function toggleMessageSelection(messageId: string, groupIds: string[]) {
    if (selectMode === 'delete') {
      if (selectedMessageIds.has(messageId)) {
        const next = new Set(selectedMessageIds);
        next.delete(messageId);
        setSelectedMessageIds(next);
        return;
      }
      setSelectedMessageIds(new Set([...selectedMessageIds, ...groupIds]));
      return;
    }
    const allSelected = groupIds.every((id) => selectedMessageIds.has(id));
    if (allSelected) {
      const next = new Set(selectedMessageIds);
      groupIds.forEach((id) => next.delete(id));
      setSelectedMessageIds(next);
      return;
    }
    const adding = groupIds.filter((id) => !selectedMessageIds.has(id));
    if (selectedMessageIds.size + adding.length > MAX_SHARE_MESSAGES) {
      toast.warning(`单次最多勾选 ${MAX_SHARE_MESSAGES} 条消息`);
      return;
    }
    setSelectedMessageIds(new Set([...selectedMessageIds, ...adding]));
  }

  /** 全选当前已加载的消息（受上限约束）；已全选时清空 */
  function toggleAllVisibleShare() {
    if (allShareSelected) {
      setSelectedMessageIds(new Set());
      return;
    }
    const next = new Set<string>();
    for (const id of allShareMessageIds) {
      if (next.size >= MAX_SHARE_MESSAGES) break;
      next.add(id);
    }
    setSelectedMessageIds(next);
    if (allShareMessageIds.length > MAX_SHARE_MESSAGES) {
      toast.warning(`单次最多勾选 ${MAX_SHARE_MESSAGES} 条，已选满`);
    }
  }

  /** 删除已勾选的消息（软删除，对话内保留删除痕迹） */
  async function handleDeleteSelectedMessages() {
    if (!activeId || selectedMessageIds.size === 0) return;
    const ids = Array.from(selectedMessageIds);
    try {
      await deleteConversationMessages(activeId, ids);
      // 与后端一致：保留行并标记为已删除，由折叠逻辑渲染删除痕迹
      queryClient.setQueryData<MessagePage>(messagesKey(activeId), (current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                ids.includes(item.id) ? { ...item, deleted: true, content: '' } : item,
              ),
            }
          : current,
      );
      toast.success(`已删除 ${ids.length} 条消息`);
      exitSelectMode();
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    }
  }

  async function handleCopySelectedShare() {
    if (!activeId || selectedMessageIds.size === 0 || sharing) return;
    setSharing(true);
    try {
      const { token } = await createConversationShare(activeId);
      const orderedIds = visibleMessages
        .filter((item) => selectedMessageIds.has(item.id))
        .map((item) => item.id);
      const query = new URLSearchParams({ messages: orderedIds.join(',') }).toString();
      const url = `${window.location.origin}${ROUTE_PATH.share(token)}?${query}`;
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        toast.error('复制失败，请手动选择分享链接');
        return;
      }
      toast.success('分享链接已复制');
      onShareEnabled();
      exitSelectMode();
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch {
      // 生成链接失败由 http 拦截器统一提示，避免重复弹窗
    } finally {
      setSharing(false);
    }
  }

  /** 生成分享图片并打开预览弹窗（不直接下载） */
  async function handleExportImage() {
    if (selectedShareMessages.length === 0 || exporting) return;
    setExporting(true);
    try {
      // 按需加载，避免图片导出依赖进入首屏包
      const { default: html2canvas } = await import('html2canvas');
      await document.fonts.ready;
      // 等待离屏节点完成布局、图片与图表渲染
      await new Promise((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
      );
      await new Promise((resolve) => window.setTimeout(resolve, 400));

      const node = exportRef.current;
      if (!node) throw new Error('export node missing');

      const canvas = await html2canvas(node, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false,
      });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('toBlob failed');

      setShareImage({ url: URL.createObjectURL(blob), blob });
    } catch {
      toast.error('图片导出失败，请稍后重试');
    } finally {
      setExporting(false);
    }
  }

  /** 关闭预览；分享模式下同时退出勾选 */
  function closeShareImage(exitMode: boolean) {
    setShareImage(null);
    if (exitMode) exitSelectMode();
  }

  async function handleCopyShareImage() {
    const current = shareImage;
    if (!current) return;
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('clipboard unsupported');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': current.blob })]);
      toast.success('图片已复制');
    } catch {
      // 浏览器不支持写入图片剪贴板时降级为下载
      downloadShareImage(current.blob);
      toast.success('图片已保存');
    } finally {
      closeShareImage(true);
    }
  }

  function handleDownloadShareImage() {
    const current = shareImage;
    if (!current) return;
    downloadShareImage(current.blob);
    toast.success('图片已保存');
    closeShareImage(true);
  }

  return {
    selectMode,
    selectedMessageIds,
    messageGroupMap,
    allShareSelected,
    selectedShareMessages,
    exporting,
    shareImageUrl: shareImage?.url ?? null,
    exitSelectMode,
    toggleMessageSelection,
    toggleAllVisibleShare,
    handleShareMessage,
    handleDeleteMessage,
    handleDeleteSelectedMessages,
    handleCopySelectedShare,
    handleExportImage,
    closeShareImage,
    handleCopyShareImage,
    handleDownloadShareImage,
  };
}

function downloadShareImage(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `店策Copilot-分享-${Date.now()}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
