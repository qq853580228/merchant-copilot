import { BellOutlined, DownOutlined, MenuOutlined } from '@ant-design/icons';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Drawer, Modal } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createConversation, listConversations, listMessagePage, listNotifications } from '@/api/client';
import { logout } from '@/api/auth';
import { Composer } from '@/components/Composer';
import { BrandLogo } from '@/components/BrandLogo';
import { ConversationSidebar } from '@/components/ConversationSidebar';
import { RenameConversationModal } from '@/components/RenameConversationModal';
import { REQUEST_KEY } from '@/constants/api';
import { ROUTE_PATH } from '@/constants/route';
import type { MessageAttachment } from '@/types';
import { getConversationTitle } from '@/utils/chat';
import { toast } from '@/utils/toast';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AttachmentPreview } from './chat/AttachmentPreview';
import { ChatHeader } from './chat/ChatHeader';
import { ChatMessages } from './chat/ChatMessages';
import { ChatShareModals } from './chat/ChatShareModals';
import { NewConversationButton } from './chat/NewConversationButton';
import { ShareSelectBar } from './chat/ShareSelectBar';
import {
  MAX_SHARE_MESSAGES,
  MESSAGE_PAGE_SIZE,
  buildMessageDisplayItems,
  conversationIdFromPath,
  conversationsKey,
  messagesKey,
  reuseDisplayItems,
  type MessageDisplayItem,
} from './chat/messages';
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

  const { activeStream, activeStreamRef, failures, startStream, resumeStream, stopStreaming } = useChatStream({
    activeId,
    onRequestSucceeded: () => {
      pendingSendRef.current = null;
    },
    onRequestFailed: (content, regenerate) => {
      if (!regenerate) restorePendingSend(content);
    },
  });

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
    closeDrawer: () => setDrawerOpen(false),
    creatingConversationRef,
  });

  const conversationsQuery = useInfiniteQuery({
    queryKey: conversationsKey,
    queryFn: ({ pageParam, signal }) => listConversations({ page: pageParam, size: 20 }, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
  });

  // 模型列表拉取与选中态回落策略收进 hook
  const { aiModels, showModelSelect, selectedModel, requestModel, onModelChange } =
    useModelSelect();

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
  useEffect(() => {
    resumedMessageIdsRef.current.clear();
  }, [activeId]);

  // 刷新/重进页面时，最后一条助手消息仍为 streaming → 自动续接后台生成的流
  useEffect(() => {
    if (!activeId || activeStream) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'assistant' || last.status !== 'streaming' || !last.id) return;
    if (resumedMessageIdsRef.current.has(last.id)) return;
    resumedMessageIdsRef.current.add(last.id);
    void resumeStream(activeId, last.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, activeStream, messages]);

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
  /** 预览弹窗与离屏导出卡片共用同一份展示项，保证所见即所得 */
  const sharePreviewDisplayItems = useMemo(
    () => buildMessageDisplayItems(sharePreviewMessages),
    [sharePreviewMessages],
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
    startStream,
    failures,
    visibleMessages,
    requestModel,
    thinking,
  });

  /** 退出登录前二次确认，防止误触；接口失败也照常清理本地登录态 */
  function confirmLogout() {
    Modal.confirm({
      title: '退出登录',
      content: '确定要退出当前账号吗？退出后需要重新登录。',
      okText: '退出登录',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await logout();
        } catch {
          // 接口失败也继续清理本地状态，避免残留登录态
        }
        useAuthStore.getState().clearAuth();
        // 清空查询缓存，避免上一个账号的会话数据泄漏到重新登录后
        queryClient.clear();
        useConversationStatusStore.getState().clear();
        navigate(ROUTE_PATH.login, { replace: true });
      },
    });
  }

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
      <header className="app-topbar">
        <div className="app-brand-area">
          <Button
            type="text"
            className="app-mobile-menu-button"
            icon={<MenuOutlined />}
            onClick={() => setDrawerOpen(true)}
            aria-label="打开会话列表"
          />
          <BrandLogo />
          <div className="app-brand-copy">
            <div>
              <strong>掌柜</strong>
              <span>商家经营参谋</span>
            </div>
            <small>MERCHANT ADVISOR</small>
          </div>
          {/* 移动端顶栏专用（桌面隐藏）：布局对齐 PC 端上下文栏——新建会话靠左，会话标题整体居中 */}
          <div className="app-topbar-context">
            {showCreateConversation && (
              <NewConversationButton onClick={handleCreateConversation} />
            )}
            <div className="context-copy">
              {isChatRoute && (
                <div
                  className="context-title"
                  onClick={activeId ? () => setRenameOpen(true) : undefined}
                  role={activeId ? 'button' : undefined}
                  tabIndex={activeId ? 0 : undefined}
                  onKeyDown={
                    activeId
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') setRenameOpen(true);
                        }
                      : undefined
                  }
                  title={activeId ? '重命名会话' : undefined}
                >
                  <h2>{conversationTitle}</h2>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="app-topbar-bell">
          <Badge count={notificationsQuery.data ?? 0} size="small">
            <Button
              type="text"
              icon={<BellOutlined />}
              onClick={() => navigate(ROUTE_PATH.alerts)}
              aria-label="通知"
            />
          </Badge>
        </div>
      </header>

      <div className="app-workspace">
        <aside
          className={`app-desktop-sidebar${sidebarCollapsed ? ' is-collapsed' : ''}${
            sidebarSnapTick ? ' sidebar-no-transition' : ''
          }`}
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
            showCreateConversation={showCreateConversation}
            sidebar={sidebar}
            title={conversationTitle}
            showContextCopy={isChatRoute}
            onOpenRename={() => setRenameOpen(true)}
            activeConversationId={activeId}
            hasActiveConversation={Boolean(activeId)}
            shareEnabled={shareEnabled}
            sharing={sharing}
            onToggleShare={(checked) => void handleToggleShare(checked)}
            onOpenSharePreview={() => setPreviewingShare(true)}
          />

          {isChatRoute ? (
            <>
              <div className="chat-messages-area">
                <ChatMessages
                  scrollRef={messageScrollRef}
                  onScroll={handleMessagesScroll}
                  activeId={activeId}
                  messages={messages}
                  loading={messagesQuery.isLoading}
                  loadFailed={messagesQuery.isError}
                  onReload={() => void messagesQuery.refetch()}
                  displayItems={displayItems}
                  /* 分享勾选用可分享分组（剔除失败回答），删除勾选用完整分组 */
                  messageGroupMap={selectMode === 'share' ? shareGroupMap : messageGroupMap}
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
                  onPreviewAttachment={handlePreviewAttachment}
                />

                {/* 阅读模式浮层：贴回末尾即隐藏） */}
                {!isFollowing && !selectMode && messages.length > 0 && (
                  <Button
                    className="chat-jump-bottom"
                    shape="circle"
                    icon={<DownOutlined />}
                    aria-label="回到底部"
                    onClick={jumpToBottom}
                  />
                )}
              </div>

              {selectMode ? (
                <ShareSelectBar
                  mode={selectMode}
                  selectedCount={selectedMessageIds.size}
                  allSelected={allShareSelected}
                  maxShareMessages={MAX_SHARE_MESSAGES}
                  sharing={sharing}
                  onToggleAll={toggleAllVisibleShare}
                  onExportImage={() => setPreviewingShare(true)}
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
                  onModelChange={onModelChange}
                  onUpload={(file) => void handleUpload(file)}
                  onRemoveAttachment={removeAttachment}
                  onPreviewAttachment={handlePreviewAttachment}
                  onSend={() => void handleSend()}
                  onStop={stopStreaming}
                />
              )}
            </>
          ) : (
            /* 看板/导入等子页面：占据 ChatHeader 以下的内容区 */
            <div className="chat-subpage">
              <Outlet />
            </div>
          )}

        </main>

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
        sharePreviewDisplayItems={sharePreviewDisplayItems}
        exportRef={exportRef}
        shareUrl={shareUrl}
        onClosePreview={() => setPreviewingShare(false)}
        onCopyImage={handleCopyShareImage}
        onDownloadImage={handleDownloadShareImage}
        onCloseShareUrl={closeShareUrl}
        onCopyShareUrl={handleCopyShareUrl}
      />
    </div>
  );
}
