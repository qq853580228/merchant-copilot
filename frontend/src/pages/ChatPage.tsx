import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createConversation, listConversations, listMessagePage, listNotifications } from '@/api/client';
import { ConversationSidebar } from '@/components/ConversationSidebar';
import { RenameConversationModal } from '@/components/RenameConversationModal';
import { REQUEST_KEY } from '@/constants/api';
import { ROUTE_PATH } from '@/constants/route';
import type { MessageAttachment } from '@/types';
import { getConversationTitle } from '@/utils/chat';
import { toast } from '@/utils/toast';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AttachmentPreview } from './chat/AttachmentPreview';
import { ChatMain } from './chat/ChatMain';
import { ChatShareModals } from './chat/ChatShareModals';
import { ChatSidebarHost } from './chat/ChatSidebarHost';
import { ChatTopbar } from './chat/ChatTopbar';
import type { ToolCallEntry } from './chat/ToolCallTrace';
import {
  MAX_SHARE_IMAGE_MESSAGES,
  MAX_SHARE_MESSAGES,
  MESSAGE_PAGE_SIZE,
  buildMessageDisplayItems,
  conversationIdFromPath,
  conversationsKey,
  messagesKey,
  reuseDisplayItems,
  type MessageDisplayItem,
} from './chat/messages';
import { useConfirmLogout } from '@/hooks/useConfirmLogout';
import { useAttachmentUpload } from './chat/useAttachmentUpload';
import { useChatStream } from './chat/useChatStream';
import { useConversationActions } from './chat/useConversationActions';
import { useGeneratingPoll } from './chat/useGeneratingPoll';
import { useMessageScroll } from './chat/useMessageScroll';
import { useMessageSelection } from './chat/useMessageSelection';
import { useModelSelect } from './chat/useModelSelect';
import { useRetryActions } from './chat/useRetryActions';
import { useShareLink } from './chat/useShareLink';
import { useAuthStore } from '@/store/auth';
import { useConversationStatusStore } from '@/store/conversationStatus';

/** 用户主动停止的消息不续流，改为延迟回查把落库的 stopped 状态拉回来（覆盖服务端停止落库的等待窗口） */
const STOPPED_REFETCH_DELAY_MS = 2000;

export function ChatPage() {
  const authStore = useAuthStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeId = useMemo(() => conversationIdFromPath(location.pathname), [location.pathname]);
  /** 未读站内通知数（顶栏铃铛角标） */
  const notificationsQuery = useQuery({
    queryKey: [REQUEST_KEY.notifications],
    queryFn: ({ signal }) => listNotifications(signal),
    select: (items) => items.filter((item) => !item.read).length,
  });
  /** 对话路由（/chat、/chat/:id）：看板/导入等子页面隐藏会话标题与消息区，改渲染 Outlet */
  const isChatRoute = useMemo(
    () => /^\/chat(\/|$)/.test(location.pathname),
    [location.pathname],
  );
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const [previewAttachment, setPreviewAttachment] = useState<MessageAttachment | null>(null);
  const [thinking, setThinking] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** 点击会话标题弹出的重命名窗 */
  const [renameOpen, setRenameOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  /** 抽屉关闭动画进行中：rc-drawer 会在动画结束时把焦点还给触发按钮，期间不让输入框抢聚焦 */
  const [drawerClosing, setDrawerClosing] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const creatingConversationRef = useRef(false);

  // 附件上传（状态/校验/上限）收进 hook
  const { attachments, uploading, handleUpload, removeAttachment, restore, clear } =
    useAttachmentUpload();

  /**
   * 发送瞬间暂存的正文与附件：输入框立即清空，只有请求失败才回显。
   * 成功后直接丢弃暂存，不再触碰草稿，避免覆盖用户生成期间新输入的内容。
   */
  const pendingSendRef = useRef<{ content: string; attachments: MessageAttachment[] } | null>(null);

  /** 回显发送时清空的内容；未清空过的路径（建议提问等）没有暂存，无需回显 */
  function restorePendingSend(content: string) {
    const pending = pendingSendRef.current;
    if (!pending) return;
    pendingSendRef.current = null;
    setDraft((current) => current || content);
    if (pending.attachments.length) {
      restore(pending.attachments);
    }
  }

  const {
    activeStream,
    activeStreamRef,
    stopping,
    failures,
    toolCalls,
    startStream,
    resumeStream,
    stopStreaming,
    wasStoppedByUser,
  } = useChatStream({
    activeId,
    onRequestSucceeded: () => {
      pendingSendRef.current = null;
    },
    onRequestFailed: (content, regenerate) => {
      if (!regenerate) restorePendingSend(content);
    },
  });

  const closeDrawer = () => {
    // 仅在抽屉确实开着时标记关闭动画，否则 afterOpenChange(false) 不会触发、标记会卡死
    if (drawerOpen) setDrawerClosing(true);
    setDrawerOpen(false);
  };

  // 会话列表操作（选择/新建/删除/重命名/置顶）收进 hook
  const {
    deletingId,
    handleSelectConversation,
    handleCreateConversation,
    handleDeleteConversation,
    handleRenameConversation,
    handleTogglePin,
  } = useConversationActions({
    activeId,
    stopStreaming,
    resetComposer: () => {
      setDraft('');
      clear();
    },
    closeDrawer,
    creatingConversationRef,
  });

  const conversationsQuery = useInfiniteQuery({
    queryKey: conversationsKey,
    queryFn: ({ pageParam, signal }) => listConversations({ page: pageParam, size: 20 }, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
  });

  // 模型列表拉取与选中态回落策略收进 hook；同时给出思考/上传能力开关
  const {
    aiModels,
    showModelSelect,
    selectedModel,
    requestModel,
    showReasoning,
    allowUpload,
    onModelChange,
  } = useModelSelect();

  // 当前模型不支持思考时强制回到快速模式，避免把 thinking=true 发给不支持的模型
  useEffect(() => {
    if (!showReasoning) setThinking(false);
  }, [showReasoning]);

  const messagesQuery = useQuery({
    queryKey: messagesKey(activeId || 'none'),
    queryFn: ({ signal }) => listMessagePage(activeId!, { limit: MESSAGE_PAGE_SIZE }, signal),
    enabled: Boolean(activeId),
    // 分页数据由本地合并维护，避免切回会话时被重新拉取覆盖为只有一页
    staleTime: Infinity,
  });

  const conversations = useMemo(
    () => conversationsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [conversationsQuery.data],
  );
  const messages = useMemo(
    () => (activeId ? (messagesQuery.data?.items ?? []) : []),
    [activeId, messagesQuery.data],
  );

  // 历史消息的落库轨迹 + 本次流式收集的轨迹合并；同 id 以本地（更新）为准
  const mergedToolCalls = useMemo(() => {
    const fromHistory: Record<string, ToolCallEntry[]> = {};
    for (const item of messages) {
      if (item.role === 'assistant' && item.toolCalls?.length) {
        fromHistory[item.id] = item.toolCalls;
      }
    }
    return { ...fromHistory, ...toolCalls };
  }, [messages, toolCalls]);

  // 滚动跟随（贴底/阅读模式/向上翻页/流式微任务滚动）整体收进 hook
  const { messageScrollRef, handleMessagesScroll, resumeFollow, isFollowing, jumpToBottom } =
    useMessageScroll({
      activeId,
      messages,
      messagesQuery,
      activeStream,
      activeStreamRef,
    });

  /** 已删除的消息只用于渲染删除痕迹，不参与分享、重新生成等逻辑 */
  const visibleMessages = useMemo(() => messages.filter((item) => !item.deleted), [messages]);
  /** 展示项结构未变时复用旧对象，让 memo 的消息行在流式输出/翻页时跳过重渲染 */
  const prevDisplayItemsRef = useRef<MessageDisplayItem[] | null>(null);
  const displayItems = useMemo(() => {
    const next = reuseDisplayItems(
      prevDisplayItemsRef.current,
      buildMessageDisplayItems(messages),
    );
    prevDisplayItemsRef.current = next;
    return next;
  }, [messages]);
  const activeConversation = conversations.find((conversation) => conversation.id === activeId);
  /** 会话标题：上下文栏（桌面）与顶栏（移动端）共用 */
  const conversationTitle = activeConversation?.title || '新会话';
  /** 新建会话入口显隐：/chat 已是空白新会话态无需再建；会话详情与看板/导入保留 */
  const showCreateConversation = !isChatRoute || Boolean(activeId);

  /** 已尝试过续接的助手消息 id：防止续流失败后 refetch 仍为 streaming 时无限重连 */
  const resumedMessageIdsRef = useRef<Set<string>>(new Set());
  /** 已安排过延迟回查的停止消息 id：避免每次消息刷新都重复排期 */
  const stoppedRefetchIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    resumedMessageIdsRef.current.clear();
  }, [activeId]);

  // 刷新/重进页面时，最后一条助手消息仍为 streaming → 自动续接后台生成的流
  useEffect(() => {
    if (!activeId || activeStream) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'assistant' || last.status !== 'streaming' || !last.id) return;
    // 用户主动停止的消息可能被本次回查短暂读成 streaming：不续接（续接会清空已展示的正文），
    // 改为延迟回查，等停止终态落库后自然变成已停止
    if (wasStoppedByUser(last.id)) {
      if (!stoppedRefetchIdsRef.current.has(last.id)) {
        stoppedRefetchIdsRef.current.add(last.id);
        window.setTimeout(() => {
          void queryClient.invalidateQueries({ queryKey: messagesKey(activeId) });
        }, STOPPED_REFETCH_DELAY_MS);
      }
      return;
    }
    // 停止进行中不发起续接，避免回查短暂读到 streaming 时被续接清空正文
    if (stopping) return;
    if (resumedMessageIdsRef.current.has(last.id)) return;
    resumedMessageIdsRef.current.add(last.id);
    void resumeStream(activeId, last.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, activeStream, messages, stopping]);

  // 切换会话时关闭正在预览的附件与重命名弹窗
  useEffect(() => {
    setPreviewAttachment(null);
    setRenameOpen(false);
  }, [activeId]);

  // 进入会话即视为已读：清除后台生成留下的未读红点
  useEffect(() => {
    if (activeId) useConversationStatusStore.getState().markRead(activeId);
  }, [activeId]);

  /** 服务端生成中的会话 id（持久化，刷新后恢复）：驱动侧边栏转圈与完成轮询 */
  const generatingList = useConversationStatusStore((state) => state.generatingIds);
  // 后台生成完成检测（轮询退避/标签页暂停/未读红点）收进 hook
  useGeneratingPoll({ generatingList, activeStream, activeId });

  // 窄屏（<1440px）打开文件预览时自动收起侧边栏，给预览面板让出合理宽度，
  // 关闭预览后恢复；预览期间用户手动展开/收起则尊重用户操作，不再接管
  const autoCollapsedRef = useRef(false);
  /**
   * 预览触发的侧栏自动切换要跳过过渡（.sidebar-no-transition）：
   * 侧栏 flex-basis 过渡期间工作区宽度逐帧变化，会让 chat-panel 每帧重排，
   * 与预览面板开关叠加即为可感知的卡顿；计数器保证连续触发时定时器重新计时。
   */
  const [sidebarSnapTick, setSidebarSnapTick] = useState(0);
  useEffect(() => {
    if (!sidebarSnapTick) return;
    const timer = window.setTimeout(() => setSidebarSnapTick(0), 320);
    return () => window.clearTimeout(timer);
  }, [sidebarSnapTick]);
  useEffect(() => {
    if (
      previewAttachment &&
      window.innerWidth < 1440 &&
      !sidebarCollapsed &&
      !autoCollapsedRef.current
    ) {
      autoCollapsedRef.current = true;
      setSidebarSnapTick((tick) => tick + 1);
      setSidebarCollapsed(true);
    } else if (!previewAttachment && autoCollapsedRef.current) {
      autoCollapsedRef.current = false;
      setSidebarSnapTick((tick) => tick + 1);
      setSidebarCollapsed(false);
    }
  }, [previewAttachment, sidebarCollapsed]);

  // 链接分享（生成/开关/复制/勾选态同步）收进 hook
  const {
    shareUrl,
    shareEnabled,
    handleShareEnabled,
    handleShareConversationFromList,
    handleToggleShare,
    handleCopyShareUrl,
    closeShareUrl,
  } = useShareLink({
    activeId,
    shared: Boolean(activeConversation?.shared),
    sharing,
    setSharing,
  });

  const {
    selectMode,
    selectedMessageIds,
    messageGroupMap,
    shareableMessages,
    shareGroupMap,
    allShareSelected,
    selectedShareMessages,
    imageExportDisabled,
    previewingShare,
    setPreviewingShare,
    exitSelectMode,
    toggleMessageSelection,
    toggleAllVisibleShare,
    handleShareMessage,
    handleDeleteMessage,
    handleDeleteSelectedMessages,
    handleCopySelectedShare,
    handleCopyShareImage,
    handleDownloadShareImage,
  } = useMessageSelection({
    activeId,
    messages,
    visibleMessages,
    streamingMessageId: activeStream?.assistantId ?? null,
    sharing,
    setSharing,
    exportRef,
    onShareEnabled: handleShareEnabled,
  });

  // 切到看板/导入等非对话路由时退出分享勾选，避免回到对话页残留勾选态
  useEffect(() => {
    if (!isChatRoute) exitSelectMode();
  }, [isChatRoute, exitSelectMode]);

  /** 分享预览展示的消息：分享勾选模式下为已勾选内容，否则为整段会话（与后端一致剔除生成失败的回答） */
  const sharePreviewMessages = useMemo(
    () =>
      selectMode === 'share' && selectedShareMessages.length > 0
        ? selectedShareMessages
        : shareableMessages,
    [selectMode, selectedShareMessages, shareableMessages],
  );

  // 从看板「用 AI 分析」跳转过来时，预填提问草稿并清除 URL 参数。
  // ChatPage 现在是常驻布局（跳转不再重新挂载），改为跟随 searchParams 变化触发
  useEffect(() => {
    const prompt = searchParams.get('prompt');
    if (prompt) {
      setDraft(prompt);
      searchParams.delete('prompt');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  async function handleSend(contentOverride?: string) {
    const sourceDraft = draft;
    const trimmed = (contentOverride ?? sourceDraft).trim();
    const hasPendingAttachments = contentOverride === undefined && attachments.length > 0;
    const hasTextContent = trimmed.length > 0;
    // 仅上传文件、未输入文字时正文留空（不再填充占位提问），附件内容由后端拼进模型上下文
    const content = hasTextContent ? trimmed : '';
    if (
      (!content && !hasPendingAttachments) ||
      content.length > 4000 ||
      uploading ||
      activeStreamRef.current ||
      stopping ||
      creatingConversationRef.current
    ) {
      return;
    }

    // 发送瞬间清空输入框与附件，只有创建会话/流式请求失败才回显，
    // 避免「消息已上屏但输入框内容要等回答完成才消失」的割裂体验
    if (contentOverride === undefined) {
      setDraft((current) => (current === sourceDraft ? '' : current));
      pendingSendRef.current = { content, attachments };
      clear();
    } else {
      // 建议提问未清空过输入框，丢弃可能残留的旧暂存，防止失败时回显错乱
      pendingSendRef.current = null;
    }

    let conversationId = activeId;
    if (!conversationId) {
      creatingConversationRef.current = true;
      setCreating(true);
      try {
        const conversation = await createConversation(getConversationTitle(content));
        conversationId = conversation.id;
        // 先切换 URL 到会话详情，再立即开始流式输出
        navigate(ROUTE_PATH.conversation(conversation.id), { replace: true });
        void queryClient.invalidateQueries({ queryKey: conversationsKey });
      } catch {
        toast.error('会话创建失败，请检查服务连接后重试。');
        // 会话没建起来即为发送失败，立即回显
        restorePendingSend(content);
        return;
      } finally {
        creatingConversationRef.current = false;
        setCreating(false);
      }
    }

    // 创建会话期间可能已有其他流开始（如点了重新生成），放弃本次发送并回显，避免内容丢失
    if (activeStreamRef.current) {
      restorePendingSend(content);
      return;
    }
    // 发送新消息时先定位到最新问答，之后用户向上滚动会暂停自动跟随
    resumeFollow();
    void startStream({
      conversationId,
      content,
      model: requestModel,
      thinking,
      attachments: contentOverride === undefined ? attachments : [],
    });
  }

  const handlePreviewAttachment = useCallback((attachment: MessageAttachment) => {
    setPreviewAttachment(attachment);
  }, []);

  // 重试/重新生成（原提问回溯 + 流式重启，回调引用保持稳定供消息行 memo）收进 hook
  const { handleRetry, handleRegenerate } = useRetryActions({
    activeId,
    activeStreamRef,
    stopping,
    startStream,
    failures,
    visibleMessages,
    requestModel,
    thinking,
  });

  const confirmLogout = useConfirmLogout();

  /** 服务端生成中的会话：侧边栏操作按钮展示转圈（含后台生成，刷新后由持久化恢复） */
  const generatingIds = useMemo(() => new Set(generatingList), [generatingList]);
  /** 生成完成但尚未查看的会话：侧边栏展示未读红点 */
  const unreadList = useConversationStatusStore((state) => state.unreadIds);
  const unreadIds = useMemo(() => new Set(unreadList), [unreadList]);

  const sidebar = (
    <ConversationSidebar
      conversations={conversations}
      activeId={activeId}
      total={conversationsQuery.data?.pages[0]?.total ?? conversations.length}
      loading={conversationsQuery.isLoading}
      loadFailed={conversationsQuery.isError && !conversationsQuery.data}
      creating={creating}
      deletingId={deletingId}
      generatingIds={generatingIds}
      unreadIds={unreadIds}
      hasMore={Boolean(conversationsQuery.hasNextPage)}
      loadingMore={conversationsQuery.isFetchingNextPage}
      onCreate={handleCreateConversation}
      onSelect={handleSelectConversation}
      onDelete={(id) => void handleDeleteConversation(id)}
      onRename={handleRenameConversation}
      onTogglePin={(id, pinned) => void handleTogglePin(id, pinned)}
      onShare={(conversation) => void handleShareConversationFromList(conversation.id)}
      onLoadMore={() => void conversationsQuery.fetchNextPage()}
      onRetryLoad={() => void conversationsQuery.refetch()}
      user={authStore?.user}
      onAnalytics={() => {
        setDrawerOpen(false);
        navigate(ROUTE_PATH.analytics);
      }}
      onDataImport={() => {
        setDrawerOpen(false);
        navigate(ROUTE_PATH.dataImport);
      }}
      onKnowledge={() => {
        setDrawerOpen(false);
        navigate(ROUTE_PATH.knowledge);
      }}
      onSettings={() => {
        setDrawerOpen(false);
        navigate(ROUTE_PATH.settings);
      }}
      onAdminUsers={() => {
        setDrawerOpen(false);
        navigate(ROUTE_PATH.adminUsers);
      }}
      onAdminAuditLogs={() => {
        setDrawerOpen(false);
        navigate(ROUTE_PATH.adminAuditLogs);
      }}
      onLogout={confirmLogout}
    />
  );

  return (
    <div className="app-shell">
      <ChatTopbar
        onOpenMenu={() => setDrawerOpen(true)}
        showCreateConversation={showCreateConversation}
        onCreateConversation={handleCreateConversation}
        isChatRoute={isChatRoute}
        conversationTitle={conversationTitle}
        hasActiveConversation={Boolean(activeId)}
        onOpenRename={() => setRenameOpen(true)}
        unreadCount={notificationsQuery.data ?? 0}
        onOpenAlerts={() => navigate(ROUTE_PATH.alerts)}
      />

      <div className="app-workspace">
        <ChatSidebarHost
          sidebar={sidebar}
          collapsed={sidebarCollapsed}
          snapTick={sidebarSnapTick}
          drawerOpen={drawerOpen}
          onCloseDrawer={closeDrawer}
          onDrawerClosed={() => setDrawerClosing(false)}
        />

        <ChatMain
          isChatRoute={isChatRoute}
          selectMode={selectMode}
          isFollowing={isFollowing}
          onJumpToBottom={jumpToBottom}
          header={{
            selectMode,
            onExitSelect: exitSelectMode,
            sidebarCollapsed,
            onExpandSidebar: () => setSidebarCollapsed(false),
            onCollapseSidebar: () => setSidebarCollapsed(true),
            onCreateConversation: handleCreateConversation,
            showCreateConversation,
            sidebar,
            title: conversationTitle,
            showContextCopy: isChatRoute,
            onOpenRename: () => setRenameOpen(true),
            activeConversationId: activeId,
            hasActiveConversation: Boolean(activeId),
            shareEnabled,
            sharing,
            onToggleShare: (checked) => void handleToggleShare(checked),
            onOpenSharePreview: () => setPreviewingShare(true),
          }}
          messages={{
            scrollRef: messageScrollRef,
            onScroll: handleMessagesScroll,
            activeId,
            messages,
            loading: messagesQuery.isLoading,
            loadFailed: messagesQuery.isError,
            onReload: () => void messagesQuery.refetch(),
            displayItems,
            /* 分享勾选用可分享分组（剔除失败回答），删除勾选用完整分组 */
            messageGroupMap: selectMode === 'share' ? shareGroupMap : messageGroupMap,
            selectMode,
            selectedMessageIds,
            failures,
            activeStream,
            toolCalls: mergedToolCalls,
            onRetry: handleRetry,
            onRegenerate: handleRegenerate,
            onShare: handleShareMessage,
            onDelete: handleDeleteMessage,
            onToggleSelect: toggleMessageSelection,
            onSelectSuggestion: (question) => void handleSend(question),
            onPreviewAttachment: handlePreviewAttachment,
          }}
          shareBar={
            selectMode
              ? {
                  mode: selectMode,
                  selectedCount: selectedMessageIds.size,
                  allSelected: allShareSelected,
                  maxShareMessages: MAX_SHARE_MESSAGES,
                  maxImageMessages: MAX_SHARE_IMAGE_MESSAGES,
                  imageDisabled: imageExportDisabled,
                  hasOlderMessages: Boolean(messagesQuery.data?.hasMore),
                  sharing,
                  onToggleAll: toggleAllVisibleShare,
                  onExportImage: () => setPreviewingShare(true),
                  onCopyLink: () => void handleCopySelectedShare(),
                  onDelete: () => void handleDeleteSelectedMessages(),
                }
              : undefined
          }
          composer={{
            value: draft,
            disabled: creating || messagesQuery.isLoading || uploading,
            isStreaming: Boolean(activeStream),
            stopping,
            uploading,
            attachments,
            models: aiModels,
            model: selectedModel,
            showModelSelect,
            showReasoning,
            allowUpload,
            thinking,
            focusKey: activeId,
            deferFocus: drawerOpen || drawerClosing,
            onThinkingChange: setThinking,
            onChange: setDraft,
            onModelChange,
            onUpload: (file) => void handleUpload(file),
            onRemoveAttachment: removeAttachment,
            onPreviewAttachment: handlePreviewAttachment,
            onSend: () => void handleSend(),
            onStop: stopStreaming,
          }}
        />

        {previewAttachment && (
          <AttachmentPreview
            key={previewAttachment.id}
            attachment={previewAttachment}
            // 退场动画有 300ms 延迟：只清理仍是自己的那条，避免误关刚打开的新预览
            onClose={() =>
              setPreviewAttachment((current) =>
                current?.id === previewAttachment.id ? null : current,
              )
            }
          />
        )}
      </div>

      <RenameConversationModal
        open={renameOpen}
        initialTitle={conversationTitle}
        onSubmit={(title) =>
          activeId ? handleRenameConversation(activeId, title) : Promise.resolve(false)
        }
        onClose={() => setRenameOpen(false)}
      />

      <ChatShareModals
        previewingShare={previewingShare}
        sharePreviewMessages={sharePreviewMessages}
        exportRef={exportRef}
        shareUrl={shareUrl}
        onClosePreview={() => setPreviewingShare(false)}
        onCopyImage={handleCopyShareImage}
        onDownloadImage={handleDownloadShareImage}
        imageDisabled={imageExportDisabled}
        onCloseShareUrl={closeShareUrl}
        onCopyShareUrl={handleCopyShareUrl}
      />
    </div>
  );
}
