import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, useCallback, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { createConversationShare, deleteConversationMessages } from '@/api/client';
import { ROUTE_PATH } from '@/constants/route';
import type { Message, MessagePage } from '@/types';
import { toast } from '@/utils/toast';
import {
  MAX_SHARE_IMAGE_MESSAGES,
  MAX_SHARE_MESSAGES,
  buildMessageGroups,
  conversationsKey,
  isShareable,
  messagesKey,
  type MessageSelectMode,
} from './messages';
import { useGroupMap } from './useGroupMap';
import { useShareImageExport } from './useShareImageExport';

interface UseMessageSelectionParams {
  activeId: string | null;
  messages: Message[];
  /** 过滤掉软删除后的消息，分享/导出只针对仍然可见的内容 */
  visibleMessages: Message[];
  /** 正在生成的助手消息 id；pending/streaming 状态也会按生成中处理 */
  streamingMessageId?: string | null;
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
  streamingMessageId,
  sharing,
  setSharing,
  exportRef,
  onShareEnabled,
}: UseMessageSelectionParams) {
  const queryClient = useQueryClient();
  const [selectMode, setSelectMode] = useState<MessageSelectMode | null>(null);
  const [selectedMessageIds, setSelectedMessageIds] = useState<Set<string>>(new Set());
  const [previewingShare, setPreviewingShare] = useState(false);

  // 切换会话时退出分享勾选模式并清空选择
  useEffect(() => {
    setSelectMode(null);
    setSelectedMessageIds(new Set());
  }, [activeId]);

  /** 正在生成的回答暂时退出可选集合，避免通过问答组联动或全选被间接选中 */
  const selectionDisabledIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of messages) {
      if (
        item.id === streamingMessageId ||
        (item.role === 'assistant' && (item.status === 'pending' || item.status === 'streaming'))
      ) {
        ids.add(item.id);
      }
    }
    return ids;
  }, [messages, streamingMessageId]);
  const selectableMessages = useMemo(
    () => messages.filter((item) => !selectionDisabledIds.has(item.id)),
    [messages, selectionDisabledIds],
  );
  const selectableVisibleMessages = useMemo(
    () => visibleMessages.filter((item) => !selectionDisabledIds.has(item.id)),
    [visibleMessages, selectionDisabledIds],
  );

  // 重新生成等场景下，若回答在生成前已被选中，进入生成态时立即移除该选择
  useEffect(() => {
    if (selectionDisabledIds.size === 0) return;
    setSelectedMessageIds((current) => {
      const next = new Set([...current].filter((id) => !selectionDisabledIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [selectionDisabledIds]);

  const messageGroups = useMemo(() => buildMessageGroups(selectableMessages), [selectableMessages]);

  /** messageId -> 所属「一问一答」组的全部 id，供列表内联勾选时按组联动；内容未变时复用上一份 Map */
  const messageGroupMap = useGroupMap(messageGroups);

  /** 可分享的消息：生成失败或仍在生成的 AI 回答不进入分享勾选、预览与链接 */
  const shareableMessages = useMemo(
    () => selectableVisibleMessages.filter(isShareable),
    [selectableVisibleMessages],
  );
  /** 分享模式下的分组基于可分享消息重建，失败回答所在的组只保留可分享部分 */
  const shareMessageGroups = useMemo(() => buildMessageGroups(shareableMessages), [shareableMessages]);
  const shareGroupMap = useGroupMap(shareMessageGroups);

  // 图片导出缓存与预生成由 useShareImageExport 内部管理
  const allShareMessageIds = useMemo(() => shareableMessages.map((m) => m.id), [shareableMessages]);
  /** 全选目标：超过上限时取最新的 N 条，保证「全选」能真正到达勾选态 */
  const allShareTargetIds = useMemo(
    () => allShareMessageIds.slice(-MAX_SHARE_MESSAGES),
    [allShareMessageIds],
  );
  const allShareSelected =
    allShareTargetIds.length > 0 &&
    allShareTargetIds.every((id) => selectedMessageIds.has(id));

  const selectedShareMessages = useMemo(
    () => shareableMessages.filter((item) => selectedMessageIds.has(item.id)),
    [shareableMessages, selectedMessageIds],
  );

  /** 预览要导出的消息条数：勾选模式为已选内容，普通预览为整段会话（与 ChatPage 的预览取数一致） */
  const imageExportCount = selectedShareMessages.length || shareableMessages.length;
  const imageExportDisabled = imageExportCount > MAX_SHARE_IMAGE_MESSAGES;

  const { handleCopyShareImage, handleDownloadShareImage } = useShareImageExport({
    exportRef,
    previewOpen: previewingShare && shareableMessages.length > 0,
    // 有回答在生成时正文持续增长：预生成的图片会立刻过期，转换也会和流式渲染抢主线程
    streaming: selectionDisabledIds.size > 0,
    imageDisabled: imageExportDisabled,
    selectedMessageIds,
    shareableMessages,
  });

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

  // Esc 退出分享/删除勾选模式；预览弹窗打开时交给弹窗自身的 Esc 关闭处理
  useEffect(() => {
    if (!selectMode) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || previewingShare) return;
      exitSelectMode();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectMode, previewingShare, exitSelectMode]);

  /** 供稳定回调读取最新的分享上下文（含已选可分享消息），避免回调身份随流式输出抖动 */
  const shareLatestRef = useRef({ activeId, selectedMessageIds, selectedShareMessages, sharing });
  shareLatestRef.current = { activeId, selectedMessageIds, selectedShareMessages, sharing };

  /**
   * 复制已勾选消息的分享链接；经 ref 读取易变数据并保持回调引用稳定
   * （它是消息气泡 onShare 的依赖，身份随流式 delta 变化会让气泡 memo 失效）。
   */
  const handleCopySelectedShare = useCallback(async () => {
    const { activeId, selectedMessageIds, selectedShareMessages, sharing } = shareLatestRef.current;
    if (!activeId || selectedMessageIds.size === 0 || sharing) return;
    const orderedIds = selectedShareMessages.map((item) => item.id);
    if (orderedIds.length === 0) return;
    setSharing(true);
    try {
      const { token } = await createConversationShare(activeId);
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
  }, [onShareEnabled, exitSelectMode, setSharing, queryClient]);

  /** 消息级分享：进入分享勾选模式并自动选中当前消息所在的「一问一答」（按可分享分组） */
  const handleShareMessage = useCallback(
    (target: Message) => {
      if (!activeId) return;
      // 如果已经在分享模式且只选了一条消息，直接复制链接
      if (selectMode === 'share' && selectedMessageIds.size === 1) {
        handleCopySelectedShare();
        return;
      }
      const preselectedIds = shareGroupMap.get(target.id) ?? [target.id];
      enterSelectMode(
        'share',
        preselectedIds.filter((id) => !selectionDisabledIds.has(id)),
      );
    },
    [
      activeId,
      shareGroupMap,
      selectionDisabledIds,
      enterSelectMode,
      selectMode,
      selectedMessageIds.size,
      handleCopySelectedShare,
    ],
  );

  /** 消息级删除：进入删除勾选模式并自动选中当前消息所在的「一问一答」 */
  const handleDeleteMessage = useCallback(
    (target: Message) => {
      if (!activeId) return;
      const preselectedIds = messageGroupMap.get(target.id) ?? [target.id];
      enterSelectMode(
        'delete',
        preselectedIds.filter((id) => !selectionDisabledIds.has(id)),
      );
    },
    [activeId, messageGroupMap, selectionDisabledIds, enterSelectMode],
  );

  /**
   * 勾选/取消单条消息：分享模式整组原子切换（取消任一项则整组取消）；
   * 删除模式允许单独取消问题或答案。引用保持稳定作为消息行 props，身份抖动会让 memo 失效。
   */
  const toggleMessageSelection = useCallback(
    (messageId: string, groupIds: string[]) => {
      if (selectionDisabledIds.has(messageId)) return;
      const selectableGroupIds = groupIds.filter((id) => !selectionDisabledIds.has(id));
      if (selectMode === 'delete') {
        const next = new Set(selectedMessageIds);
        if (selectedMessageIds.has(messageId)) next.delete(messageId);
        else selectableGroupIds.forEach((id) => next.add(id));
        setSelectedMessageIds(next);
        return;
      }
      const allSelected = selectableGroupIds.every((id) => selectedMessageIds.has(id));
      if (allSelected) {
        const next = new Set(selectedMessageIds);
        selectableGroupIds.forEach((id) => next.delete(id));
        setSelectedMessageIds(next);
        return;
      }
      const adding = selectableGroupIds.filter((id) => !selectedMessageIds.has(id));
      if (selectedMessageIds.size + adding.length > MAX_SHARE_MESSAGES) {
        toast.warning(`单次最多勾选 ${MAX_SHARE_MESSAGES} 条消息`);
        return;
      }
      setSelectedMessageIds(new Set([...selectedMessageIds, ...adding]));
    },
    [selectMode, selectedMessageIds, selectionDisabledIds],
  );

  /** 全选当前可见（已加载）的消息；超过上限时只选最新的 N 条，已全选时清空 */
  function toggleAllVisibleShare() {
    if (allShareSelected) {
      setSelectedMessageIds(new Set());
      return;
    }
    setSelectedMessageIds(new Set(allShareTargetIds));
    if (allShareMessageIds.length > MAX_SHARE_MESSAGES) {
      toast.warning(`单次最多勾选 ${MAX_SHARE_MESSAGES} 条，已选最新的 ${MAX_SHARE_MESSAGES} 条`);
    }
  }

  /** 删除已勾选的消息（软删除，对话内保留删除痕迹） */
  async function handleDeleteSelectedMessages() {
    if (!activeId || selectedMessageIds.size === 0) return;
    const ids = Array.from(selectedMessageIds).filter((id) => !selectionDisabledIds.has(id));
    if (ids.length === 0) return;
    try {
      await deleteConversationMessages(activeId, ids);
      // 与后端一致：保留行并标记为已删除，由折叠逻辑渲染删除痕迹
      queryClient.setQueryData<MessagePage>(messagesKey(activeId), (current) => {
        if (!current) return current;
        const items = current.items.map((item) =>
          ids.includes(item.id) ? { ...item, deleted: true, content: '' } : item,
        );
        return { ...current, items };
      });
      toast.success(`已删除 ${ids.length} 条消息`);
      exitSelectMode();
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    }
  }

  return {
    selectMode,
    selectedMessageIds,
    messageGroupMap,
    shareableMessages,
    shareGroupMap,
    allShareSelected,
    selectedShareMessages,
    imageExportDisabled,
    exitSelectMode,
    toggleMessageSelection,
    toggleAllVisibleShare,
    handleShareMessage,
    handleDeleteMessage,
    handleDeleteSelectedMessages,
    handleCopySelectedShare,
    handleCopyShareImage,
    handleDownloadShareImage,
    previewingShare,
    setPreviewingShare,
  };
}
