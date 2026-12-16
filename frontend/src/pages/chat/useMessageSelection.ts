import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, useCallback, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { createConversationShare, deleteConversationMessages } from '@/api/client';
import { ROUTE_PATH } from '@/constants/route';
import type { Message, MessagePage } from '@/types';
import { toast } from '@/utils/toast';
import {
  MAX_SHARE_MESSAGES,
  buildMessageGroups,
  conversationsKey,
  isSameMessageGroupMap,
  isShareable,
  messagesKey,
  type MessageGroup,
  type MessageSelectMode,
} from './messages';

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

/** messageId -> 所属分组全部 id；分组内容未变时复用上一份 Map，避免流式输出期间下游列表重渲染 */
function useGroupMap(groups: MessageGroup[]): Map<string, string[]> {
  const groupMapRef = useRef<Map<string, string[]> | null>(null);
  return useMemo(() => {
    const map = new Map<string, string[]>();
    for (const group of groups) {
      for (const id of group.messageIds) map.set(id, group.messageIds);
    }
    const previous = groupMapRef.current;
    if (previous && isSameMessageGroupMap(previous, map)) return previous;
    groupMapRef.current = map;
    return map;
  }, [groups]);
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
  const [generating, setGenerating] = useState(false);
  const [previewingShare, setPreviewingShare] = useState(false);

  // 切换会话时退出分享勾选模式并清空选择
  useEffect(() => {
    setSelectMode(null);
    setSelectedMessageIds(new Set());
  }, [activeId]);

  const messageGroups = useMemo(() => buildMessageGroups(messages), [messages]);

  /** messageId -> 所属「一问一答」组的全部 id，供列表内联勾选时按组联动；内容未变时复用上一份 Map */
  const messageGroupMap = useGroupMap(messageGroups);

  /** 可分享的消息：生成失败的 AI 回答不进入分享勾选、预览与链接 */
  const shareableMessages = useMemo(() => visibleMessages.filter(isShareable), [visibleMessages]);
  /** 分享模式下的分组基于可分享消息重建，失败回答所在的组只保留可分享部分 */
  const shareMessageGroups = useMemo(() => buildMessageGroups(shareableMessages), [shareableMessages]);
  const shareGroupMap = useGroupMap(shareMessageGroups);

  /**
   * 已生成的分享图片缓存：预览是普通 HTML，只有点击复制/下载才转换成图片；
   * 同一批内容重复操作时复用缓存，勾选或消息变化后失效。
   */
  const shareImageBlobRef = useRef<Blob | null>(null);
  useEffect(() => {
    shareImageBlobRef.current = null;
  }, [selectedMessageIds, shareableMessages]);

  const allShareMessageIds = useMemo(
    () => shareableMessages.map((item) => item.id),
    [shareableMessages],
  );
  const allShareSelected =
    allShareMessageIds.length > 0 && allShareMessageIds.every((id) => selectedMessageIds.has(id));

  const selectedShareMessages = useMemo(
    () => shareableMessages.filter((item) => selectedMessageIds.has(item.id)),
    [shareableMessages, selectedMessageIds],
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

  // Esc 退出分享/删除勾选模式；预览弹窗打开时交给弹窗自身的 Esc 关闭处理
  useEffect(() => {
    if (!selectMode) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (previewingShare) return;
      exitSelectMode();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectMode, previewingShare, exitSelectMode]);

  /** 供稳定回调读取最新的分享上下文，避免回调身份随流式输出抖动 */
  const copyShareLatestRef = useRef({ activeId, selectedMessageIds, shareableMessages, sharing });
  copyShareLatestRef.current = { activeId, selectedMessageIds, shareableMessages, sharing };

  /**
   * 复制已勾选消息的分享链接。
   * 通过 ref 读取易变数据并保持回调引用稳定：它是消息气泡 onShare 的依赖，
   * 若身份随每次流式 delta 变化，会让所有已渲染气泡的 memo 失效。
   */
  const handleCopySelectedShare = useCallback(async () => {
    const { activeId, selectedMessageIds, shareableMessages, sharing } = copyShareLatestRef.current;
    if (!activeId || selectedMessageIds.size === 0 || sharing) return;
    setSharing(true);
    try {
      const { token } = await createConversationShare(activeId);
      const orderedIds = shareableMessages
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
      enterSelectMode('share', shareGroupMap.get(target.id) ?? [target.id]);
    },
    [activeId, shareGroupMap, enterSelectMode, selectMode, selectedMessageIds.size, handleCopySelectedShare],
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
   * 引用保持稳定：作为消息行的 props 传入，身份抖动会让 memo 失效。
   */
  const toggleMessageSelection = useCallback(
    (messageId: string, groupIds: string[]) => {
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
    },
    [selectMode, selectedMessageIds],
  );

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

  /**
   * 把离屏分享卡片渲染为 PNG Blob。
   * 预览弹窗始终展示普通 HTML，只有点击「复制图片 / 下载图片」才走到这里做转换。
   */
  async function generateShareImageBlob(): Promise<Blob> {
    const cached = shareImageBlobRef.current;
    if (cached) return cached;

    const node = exportRef.current;
    if (!node) throw new Error('export node missing');

    // 按需加载，避免图片导出依赖进入首屏包
    const { default: html2canvas } = await import('html2canvas');
    await document.fonts.ready;
    // 等待离屏节点完成布局、图片与图表渲染
    await new Promise((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
    );
    await new Promise((resolve) => window.setTimeout(resolve, 400));

    const canvas = await html2canvas(node, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
    });
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('toBlob failed');

    shareImageBlobRef.current = blob;
    return blob;
  }

  /** 复制分享图片：转换成功后写入剪贴板，不支持图片剪贴板时降级为下载 */
  async function handleCopyShareImage() {
    if (generating) return;
    setGenerating(true);
    try {
      const blob = await generateShareImageBlob();
      try {
        if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
          throw new Error('clipboard unsupported');
        }
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast.success('图片已复制');
      } catch {
        downloadShareImage(blob);
        toast.success('图片已保存');
      }
    } catch {
      toast.error('图片导出失败，请稍后重试');
    } finally {
      setGenerating(false);
    }
  }

  /** 下载分享图片：转换成功后直接保存 PNG */
  async function handleDownloadShareImage() {
    if (generating) return;
    setGenerating(true);
    try {
      const blob = await generateShareImageBlob();
      downloadShareImage(blob);
      toast.success('图片已保存');
    } catch {
      toast.error('图片导出失败，请稍后重试');
    } finally {
      setGenerating(false);
    }
  }

  return {
    selectMode,
    selectedMessageIds,
    messageGroupMap,
    /** 分享用：可分享消息及其分组（失败回答已剔除） */
    shareableMessages,
    shareGroupMap,
    allShareSelected,
    selectedShareMessages,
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

function downloadShareImage(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `掌柜-分享-${Date.now()}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
