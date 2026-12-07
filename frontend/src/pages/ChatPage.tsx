import { BarChartOutlined, CopyOutlined, MenuOutlined } from '@ant-design/icons';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Avatar, Button, Drawer, Input, Modal } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState, type UIEvent } from 'react';
import {
  assetUrl,
  createConversation,
  createConversationShare,
  deleteConversation,
  disableConversationShare,
  listAiModels,
  listConversations,
  listMessagePage,
  updateConversation,
  uploadFile,
} from '@/api/client';
import { Composer } from '@/components/Composer';
import { ConversationSidebar } from '@/components/ConversationSidebar';
import { MessageBubble } from '@/components/MessageBubble';
import { ROUTE_PATH } from '@/constants/route';
import type { Conversation, Message, MessageAttachment, MessagePage } from '@/types';
import { findPreviousUserContent, getConversationTitle } from '@/utils/chat';
import { toast } from '@/utils/toast';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ChatHeader } from './chat/ChatHeader';
import { ChatMessages } from './chat/ChatMessages';
import { ShareImagePreviewModal } from './chat/ShareImagePreviewModal';
import { ShareSelectBar } from './chat/ShareSelectBar';
import {
  MAX_SHARE_MESSAGES,
  MESSAGE_PAGE_SIZE,
  buildMessageDisplayItems,
  conversationIdFromPath,
  conversationsKey,
  messagesKey,
} from './chat/messages';
import { useChatStream } from './chat/useChatStream';
import { useMessageSelection } from './chat/useMessageSelection';

const noop = () => undefined;

export function ChatPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeId = useMemo(() => conversationIdFromPath(location.pathname), [location.pathname]);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [selectedModel, setSelectedModel] = useState('');
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareEnabled, setShareEnabled] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const creatingConversationRef = useRef(false);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const loadingOlderRef = useRef(false);
  /** 记录因「加载更早消息」而需要跳过自动滚底的会话 */
  const skipScrollConversationRef = useRef<string | null>(null);
  /** 记录已完成首屏定位的会话，进入会话时直接跳到底部而不做滚动动画 */
  const lastScrollConversationRef = useRef<string | null>(null);
  /** 首屏贴底阶段：期间不触发向上翻页，也不做平滑滚动 */
  const initialPinningRef = useRef(false);

  const { activeStream, activeStreamRef, failures, startStream, stopStreaming } = useChatStream({
    activeId,
    onRequestSucceeded: (content, regenerate) => {
      setDraft((current) => (current === content ? '' : current));
      if (!regenerate) setAttachments([]);
    },
    onRequestFailed: (content, regenerate) => {
      if (!regenerate) setDraft((current) => current || content);
    },
  });

  const conversationsQuery = useInfiniteQuery({
    queryKey: conversationsKey,
    queryFn: ({ pageParam, signal }) => listConversations({ page: pageParam, size: 20 }, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
  });

  const aiModelsQuery = useQuery({
    queryKey: ['ai-models'],
    queryFn: ({ signal }) => listAiModels(signal),
    staleTime: 5 * 60 * 1000,
  });

  const aiModels = aiModelsQuery.data?.models ?? [];
  const showModelSelect = aiModelsQuery.data?.provider !== 'none' && aiModels.length > 0;
  const requestModel = showModelSelect && selectedModel ? selectedModel : undefined;

  useEffect(() => {
    const data = aiModelsQuery.data;
    if (!data) return;
    setSelectedModel((current) => {
      if (current && data.models.some((model) => model.id === current)) return current;
      const preferred = data.models.some((model) => model.id === data.defaultModel)
        ? data.defaultModel
        : data.models[0]?.id;
      return preferred ?? '';
    });
  }, [aiModelsQuery.data]);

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
  /** 已删除的消息只用于渲染删除痕迹，不参与分享、重新生成等逻辑 */
  const visibleMessages = useMemo(() => messages.filter((item) => !item.deleted), [messages]);
  const displayItems = useMemo(() => buildMessageDisplayItems(messages), [messages]);
  const activeConversation = conversations.find((conversation) => conversation.id === activeId);

  // 会话切换或分享状态变化时，同步详情页的「分享」勾选状态
  useEffect(() => {
    setShareEnabled(Boolean(activeConversation?.shared));
  }, [activeId, activeConversation?.shared]);

  const {
    selectMode,
    selectedMessageIds,
    messageGroupMap,
    allShareSelected,
    selectedShareMessages,
    exporting,
    shareImageUrl,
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
  } = useMessageSelection({
    activeId,
    messages,
    visibleMessages,
    sharing,
    setSharing,
    exportRef,
    onShareEnabled: () => setShareEnabled(true),
  });

  // 长会话只渲染可视区域附近的消息，避免 Markdown 全量渲染导致滚动卡顿
  const messageVirtualizer = useVirtualizer({
    count: displayItems.length,
    getScrollElement: () => messageScrollRef.current,
    estimateSize: (index) => (displayItems[index]?.type === 'deleted' ? 48 : 160),
    overscan: 4,
    getItemKey: (index) => displayItems[index]?.key ?? index,
  });

  // 从看板「用 AI 分析」跳转过来时，预填提问草稿并清除 URL 参数
  useEffect(() => {
    const prompt = searchParams.get('prompt');
    if (prompt) {
      setDraft(prompt);
      searchParams.delete('prompt');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 进入会话：首屏消息到达后直接贴底，不做平滑动画。
  // 依赖只用 isSuccess，避免向上翻页合并消息时被 cleanup 中断。
  useEffect(() => {
    if (!activeId || !messagesQuery.isSuccess) return;
    if (lastScrollConversationRef.current === activeId) return;

    const container = messageScrollRef.current;
    if (!container) return;

    lastScrollConversationRef.current = activeId;
    initialPinningRef.current = true;

    const pin = () => {
      container.scrollTop = container.scrollHeight;
    };
    pin();

    // 虚拟列表和富文本（图表/表格）高度会随后续测量变化，稳定前持续校正
    const content = container.firstElementChild;
    let observer: ResizeObserver | null = null;
    if (content) {
      observer = new ResizeObserver(pin);
      observer.observe(content);
    }
    const timer = window.setTimeout(() => {
      observer?.disconnect();
      initialPinningRef.current = false;
    }, 2500);

    const stopPinning = () => {
      observer?.disconnect();
      window.clearTimeout(timer);
      initialPinningRef.current = false;
    };
    // 用户主动滚动时立即停止贴底，避免打断阅读
    container.addEventListener('wheel', stopPinning, { once: true, passive: true });
    container.addEventListener('touchmove', stopPinning, { once: true, passive: true });

    // 兜底：首帧高度可能尚未测量，连续几帧再校正
    let raf = window.requestAnimationFrame(pin);
    raf = window.requestAnimationFrame(() => {
      raf = window.requestAnimationFrame(pin);
    });

    return () => {
      stopPinning();
      window.cancelAnimationFrame(raf);
      container.removeEventListener('wheel', stopPinning);
      container.removeEventListener('touchmove', stopPinning);
      // 允许 StrictMode 的重复挂载或再次进入时重新定位
      if (lastScrollConversationRef.current === activeId) {
        lastScrollConversationRef.current = null;
      }
    };
  }, [activeId, messagesQuery.isSuccess]);

  useEffect(() => {
    // 向上加载更早消息时保持当前视口，交给 loadOlderMessages 修正滚动位置
    if (skipScrollConversationRef.current === activeId) {
      skipScrollConversationRef.current = null;
      return;
    }
    if (!activeId) {
      lastScrollConversationRef.current = null;
      return;
    }
    if (!messagesQuery.data) return;
    // 首屏贴底阶段由上面的 effect 负责
    if (initialPinningRef.current) return;

    const frame = window.requestAnimationFrame(() => {
      const container = messageScrollRef.current;
      if (!container) return;
      container.scrollTo({
        top: container.scrollHeight,
        behavior: activeStream ? 'auto' : 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeId, messages, activeStream, messagesQuery.data]);

  async function loadOlderMessages() {
    if (!activeId || loadingOlderRef.current) return;
    const page = queryClient.getQueryData<MessagePage>(messagesKey(activeId));
    if (!page?.hasMore || !page.nextCursor) return;

    loadingOlderRef.current = true;
    try {
      const older = await listMessagePage(activeId, {
        before: page.nextCursor,
        limit: MESSAGE_PAGE_SIZE,
      });
      if (older.items.length === 0) {
        queryClient.setQueryData<MessagePage>(messagesKey(activeId), (current) =>
          current ? { ...current, hasMore: older.hasMore, nextCursor: older.nextCursor } : older,
        );
        loadingOlderRef.current = false;
        return;
      }
      const container = messageScrollRef.current;
      const previousHeight = container?.scrollHeight ?? 0;
      skipScrollConversationRef.current = activeId;
      queryClient.setQueryData<MessagePage>(messagesKey(activeId), (current) =>
        current
          ? {
              items: [...older.items, ...current.items],
              hasMore: older.hasMore,
              nextCursor: older.nextCursor,
            }
          : older,
      );
      // 旧消息插入到顶部后，按高度差补偿 scrollTop，避免视口跳动
      window.requestAnimationFrame(() => {
        const element = messageScrollRef.current;
        if (element) element.scrollTop += element.scrollHeight - previousHeight;
        // 等这次布局变化引发的 scroll 事件处理完再解锁，避免同一次滚动连续加载两页
        window.setTimeout(() => {
          loadingOlderRef.current = false;
        }, 200);
      });
    } catch {
      skipScrollConversationRef.current = null;
      loadingOlderRef.current = false;
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    }
  }

  function handleMessagesScroll(event: UIEvent<HTMLDivElement>) {
    // 首屏贴底阶段忽略滚动事件，避免误触发向上翻页
    if (initialPinningRef.current) return;
    if (event.currentTarget.scrollTop <= 80) void loadOlderMessages();
  }

  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
  const DOCUMENT_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'xls', 'csv'];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;

  async function handleUpload(file: File) {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isImage = IMAGE_TYPES.includes(file.type) || IMAGE_EXTENSIONS.includes(extension);
    const isDocument = DOCUMENT_EXTENSIONS.includes(extension);
    if (!isImage && !isDocument) {
      toast.error('仅支持图片（PNG/JPEG/WebP/GIF）或文档（PDF/Word/Excel/CSV）');
      return;
    }
    if (isImage && file.size > MAX_IMAGE_BYTES) {
      toast.error('图片大小不能超过 5MB');
      return;
    }
    if (!isImage && file.size > MAX_DOCUMENT_BYTES) {
      toast.error('文档大小不能超过 15MB');
      return;
    }
    if (attachments.length >= 4) {
      toast.warning('一次最多上传 4 个附件');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadFile(file);
      setAttachments((current) =>
        current.length >= 4
          ? current
          : [...current, { ...uploaded, url: assetUrl(uploaded.url) }],
      );
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    } finally {
      setUploading(false);
    }
  }

  async function handleSend(contentOverride?: string) {
    const sourceDraft = draft;
    const trimmed = (contentOverride ?? sourceDraft).trim();
    const hasPendingAttachments = contentOverride === undefined && attachments.length > 0;
    const content = trimmed || (hasPendingAttachments ? '请分析我上传的文件' : '');
    if (
      !content ||
      content.length > 4000 ||
      uploading ||
      activeStreamRef.current ||
      creatingConversationRef.current
    ) {
      return;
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
        return;
      } finally {
        creatingConversationRef.current = false;
        setCreating(false);
      }
    }

    if (contentOverride === undefined) {
      setDraft((current) => (current === sourceDraft ? '' : current));
    }
    void startStream({
      conversationId,
      content,
      model: requestModel,
      thinking,
      attachments: contentOverride === undefined ? attachments : [],
    });
  }

  function handleSelectConversation(id: string) {
    setDrawerOpen(false);
    if (id === activeId) return;
    navigate(ROUTE_PATH.conversation(id));
  }

  function handleCreateConversation() {
    if (creatingConversationRef.current) return;
    stopStreaming();
    setDraft('');
    setAttachments([]);
    setDrawerOpen(false);
    navigate(ROUTE_PATH.chat);
  }

  async function handleDeleteConversation(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await deleteConversation(id);
      queryClient.removeQueries({ queryKey: messagesKey(id), exact: true });
      if (id === activeId) {
        stopStreaming();
        setDraft('');
        setAttachments([]);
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

  // 通过 ref 引用最新的 startStream，避免回调随每次渲染变化导致消息行重复渲染
  const startStreamRef = useRef(startStream);
  startStreamRef.current = startStream;

  const getPromptForAssistant = useCallback(
    (assistant: Message): string => {
      const failure = failures[assistant.id];
      if (failure) return failure.content;
      const assistantIndex = visibleMessages.findIndex((item) => item.id === assistant.id);
      return findPreviousUserContent(visibleMessages, assistantIndex);
    },
    [failures, visibleMessages],
  );

  const handleRetry = useCallback(
    (assistant: Message) => {
      if (!activeId || activeStreamRef.current) return;
      const content = getPromptForAssistant(assistant);
      if (!content) return;
      void startStreamRef.current({
        conversationId: activeId,
        content,
        regenerate: true,
        model: requestModel,
        thinking,
        replaceAssistantId: assistant.id,
        targetMessageId: assistant.id,
      });
    },
    [activeId, activeStreamRef, getPromptForAssistant, requestModel, thinking],
  );

  const handleRegenerate = useCallback(
    (assistant: Message) => {
      if (!activeId || activeStreamRef.current) return;
      const content = getPromptForAssistant(assistant);
      if (!content) {
        toast.warning('未找到对应的提问，暂时无法重新生成。');
        return;
      }
      void startStreamRef.current({
        conversationId: activeId,
        content,
        regenerate: true,
        model: requestModel,
        thinking,
        replaceAssistantId: assistant.id,
        targetMessageId: assistant.id,
      });
    },
    [activeId, activeStreamRef, getPromptForAssistant, requestModel, thinking],
  );

  async function handleShareConversation() {
    if (!activeId || sharing) return;
    setSharing(true);
    try {
      const { token } = await createConversationShare(activeId);
      setShareUrl(`${window.location.origin}${ROUTE_PATH.share(token)}`);
      setShareEnabled(true);
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch {
      // 请求层已统一提示失败原因；会话可能已不存在，刷新最近列表
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } finally {
      setSharing(false);
    }
  }

  /** 最近会话「更多」菜单：分享指定会话为链接 */
  async function handleShareConversationFromList(conversation: Conversation) {
    if (sharing) return;
    setSharing(true);
    try {
      const { token } = await createConversationShare(conversation.id);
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

  const sidebar = (
    <ConversationSidebar
      conversations={conversations}
      activeId={activeId}
      total={conversationsQuery.data?.pages[0]?.total ?? conversations.length}
      loading={conversationsQuery.isLoading}
      loadFailed={conversationsQuery.isError && !conversationsQuery.data}
      creating={creating}
      deletingId={deletingId}
      hasMore={Boolean(conversationsQuery.hasNextPage)}
      loadingMore={conversationsQuery.isFetchingNextPage}
      showCreate={Boolean(activeId)}
      onCreate={handleCreateConversation}
      onSelect={handleSelectConversation}
      onDelete={(id) => void handleDeleteConversation(id)}
      onRename={handleRenameConversation}
      onTogglePin={(id, pinned) => void handleTogglePin(id, pinned)}
      onShare={handleShareConversationFromList}
      onLoadMore={() => void conversationsQuery.fetchNextPage()}
      onRetryLoad={() => void conversationsQuery.refetch()}
    />
  );

  return (
    <div className="app-shell">
      <header className="app-topbar">
        <div className="app-brand-area">
          <Button
            type="text"
            className="app-mobile-menu-button"
            icon={<MenuOutlined />}
            onClick={() => setDrawerOpen(true)}
            aria-label="打开会话列表"
          />
          <div className="app-brand-logo" aria-hidden="true">
            <BarChartOutlined />
          </div>
          <div className="app-brand-copy">
            <div>
              <strong>店策</strong>
              <span>商家经营 Copilot</span>
            </div>
            <small>MERCHANT INTELLIGENCE</small>
          </div>
        </div>
        <div className="app-topbar-right">
          <Button
            type="text"
            icon={<BarChartOutlined />}
            onClick={() => navigate(ROUTE_PATH.analytics)}
          >
            经营分析
          </Button>
          <span className="app-online-status">
            <i />
            经营助手在线
          </span>
          <span className="app-topbar-divider" />
          <Avatar size={34} className="app-merchant-avatar">
            商
          </Avatar>
          <span className="app-merchant-label">商家工作台</span>
        </div>
      </header>

      <div className="app-workspace">
        <aside
          className={`app-desktop-sidebar${sidebarCollapsed ? ' is-collapsed' : ''}`}
          aria-hidden={sidebarCollapsed}
        >
          {sidebar}
        </aside>
        <Drawer
          className="app-mobile-sidebar-drawer"
          placement="left"
          width={286}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          closable={false}
          styles={{ body: { padding: 0 } }}
        >
          {sidebar}
        </Drawer>

        <main className={`chat-panel ${selectMode ? 'is-share-select' : ''}`}>
          <ChatHeader
            selectMode={selectMode}
            onExitSelect={exitSelectMode}
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            onCollapseSidebar={() => setSidebarCollapsed(true)}
            onCreateConversation={handleCreateConversation}
            sidebar={sidebar}
            title={activeConversation?.title || '新的经营会话'}
            hasActiveConversation={Boolean(activeId)}
            shareEnabled={shareEnabled}
            sharing={sharing}
            onToggleShare={(checked) => void handleToggleShare(checked)}
            onShowShareLink={() => void handleShareConversation()}
          />

          <ChatMessages
            scrollRef={messageScrollRef}
            onScroll={handleMessagesScroll}
            activeId={activeId}
            messages={messages}
            loading={messagesQuery.isLoading}
            loadFailed={messagesQuery.isError}
            onReload={() => void messagesQuery.refetch()}
            displayItems={displayItems}
            virtualizer={messageVirtualizer}
            messageGroupMap={messageGroupMap}
            selectMode={selectMode}
            selectedMessageIds={selectedMessageIds}
            failures={failures}
            activeStream={activeStream}
            onRetry={handleRetry}
            onRegenerate={handleRegenerate}
            onShare={handleShareMessage}
            onDelete={handleDeleteMessage}
            onToggleSelect={toggleMessageSelection}
            onSelectSuggestion={(question) => void handleSend(question)}
          />

          {selectMode ? (
            <ShareSelectBar
              mode={selectMode}
              selectedCount={selectedMessageIds.size}
              allSelected={allShareSelected}
              maxShareMessages={MAX_SHARE_MESSAGES}
              exporting={exporting}
              sharing={sharing}
              onToggleAll={toggleAllVisibleShare}
              onExportImage={() => void handleExportImage()}
              onCopyLink={() => void handleCopySelectedShare()}
              onDelete={() => void handleDeleteSelectedMessages()}
            />
          ) : (
            <Composer
              value={draft}
              disabled={creating || messagesQuery.isLoading || uploading}
              isStreaming={Boolean(activeStream)}
              uploading={uploading}
              attachments={attachments}
              models={aiModels}
              model={selectedModel}
              showModelSelect={showModelSelect}
              thinking={thinking}
              onThinkingChange={setThinking}
              onChange={setDraft}
              onModelChange={setSelectedModel}
              onUpload={(file) => void handleUpload(file)}
              onRemoveAttachment={(id) =>
                setAttachments((current) => current.filter((item) => item.id !== id))
              }
              onSend={() => void handleSend()}
              onStop={stopStreaming}
            />
          )}
        </main>
      </div>

      {exporting && (
        <div className="share-export-capture" aria-hidden="true">
          <div className="share-export-card" ref={exportRef}>
            <div className="share-export-head">
              <span className="share-export-brand">店策 Copilot</span>
              <span className="share-export-sub">经营会话分享</span>
            </div>
            <div className="share-export-messages">
              {selectedShareMessages.map((item) => (
                <MessageBubble
                  key={item.id}
                  message={item}
                  canRegenerate={false}
                  onRetry={noop}
                  onRegenerate={noop}
                />
              ))}
            </div>
            <div className="share-export-foot">由店策 Copilot 生成的经营分析内容</div>
          </div>
        </div>
      )}

      <ShareImagePreviewModal
        open={Boolean(shareImageUrl)}
        imageUrl={shareImageUrl}
        onClose={() => closeShareImage(false)}
        onCopy={() => void handleCopyShareImage()}
        onDownload={handleDownloadShareImage}
      />

      <Modal
        title="分享这段会话"
        open={Boolean(shareUrl)}
        onCancel={() => setShareUrl(null)}
        footer={[
          <Button
            key="copy"
            type="primary"
            icon={<CopyOutlined />}
            onClick={() => void handleCopyShareUrl()}
          >
            复制链接
          </Button>,
        ]}
      >
        <p className="share-modal-tip">任何拿到链接的人都可以查看这段对话（只读）。</p>
        <Input
          readOnly
          value={shareUrl ?? ''}
          onFocus={(event) => event.currentTarget.select()}
        />
      </Modal>
    </div>
  );
}
