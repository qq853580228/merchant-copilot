import {
  BarChartOutlined,
  MenuOutlined,
  SafetyCertificateOutlined,
  ThunderboltFilled,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App as AntApp, Avatar, Button, Drawer, Skeleton, Tag } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createConversation,
  deleteConversation,
  listConversations,
  listMessages,
  streamConversationMessage,
  StreamRequestError,
} from '@/api/client';
import { Composer } from '@/components/Composer';
import { ConversationSidebar } from '@/components/ConversationSidebar';
import { MessageBubble } from '@/components/MessageBubble';
import { Welcome } from '@/components/Welcome';
import type { Conversation, Message } from '@/types';
import { ROUTE_PATH } from '@/constants/route';
import { createClientMessageId, findPreviousUserContent, getConversationTitle } from '@/utils/chat';
import { useNavigate, useSearchParams } from 'react-router-dom';

const conversationsKey = ['conversations'] as const;
const messagesKey = (conversationId: string) => ['messages', conversationId] as const;

interface ActiveStream {
  conversationId: string;
  assistantId: string;
  startedAt: number;
}

interface FailureInfo {
  message: string;
  retryable: boolean;
  content: string;
  conversationId: string;
}

interface StartStreamOptions {
  conversationId: string;
  content: string;
  regenerate?: boolean;
  replaceAssistantId?: string;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function ChatPage() {
  const queryClient = useQueryClient();
  const { message } = AntApp.useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [activeStream, setActiveStream] = useState<ActiveStream | null>(null);
  const [failures, setFailures] = useState<Record<string, FailureInfo>>({});
  const activeStreamRef = useRef<ActiveStream | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const creatingConversationRef = useRef(false);
  const initializedSelectionRef = useRef(false);
  const messageScrollRef = useRef<HTMLDivElement>(null);

  const conversationsQuery = useQuery({
    queryKey: conversationsKey,
    queryFn: ({ signal }) => listConversations(signal),
  });

  const messagesQuery = useQuery({
    queryKey: messagesKey(activeId || 'none'),
    queryFn: ({ signal }) => listMessages(activeId!, signal),
    enabled: Boolean(activeId),
  });

  const conversations = useMemo(() => conversationsQuery.data ?? [], [conversationsQuery.data]);
  const messages = useMemo(
    () => (activeId ? (messagesQuery.data ?? []) : []),
    [activeId, messagesQuery.data],
  );
  const activeConversation = conversations.find((conversation) => conversation.id === activeId);
  const lastMessage = messages[messages.length - 1];

  const createMutation = useMutation({
    mutationFn: (title: string) => createConversation(title),
    onSuccess: (conversation) => {
      queryClient.setQueryData<Conversation[]>(conversationsKey, (current = []) => [
        conversation,
        ...current,
      ]);
      queryClient.setQueryData(messagesKey(conversation.id), []);
      setActiveId(conversation.id);
      setDrawerOpen(false);
    },
  });

  useEffect(() => {
    if (initializedSelectionRef.current || !conversationsQuery.data) return;
    initializedSelectionRef.current = true;
    if (!activeId && conversationsQuery.data[0]) setActiveId(conversationsQuery.data[0].id);
  }, [activeId, conversationsQuery.data]);

  useEffect(() => {
    return () => abortControllerRef.current?.abort();
  }, []);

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

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const container = messageScrollRef.current;
      if (!container) return;
      container.scrollTo({
        top: container.scrollHeight,
        behavior: activeStream ? 'auto' : 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeId, messages, activeStream]);

  function updateMessage(
    conversationId: string,
    messageId: string,
    updater: (message: Message) => Message,
  ) {
    queryClient.setQueryData<Message[]>(messagesKey(conversationId), (current = []) =>
      current.map((item) => (item.id === messageId ? updater(item) : item)),
    );
  }

  function clearActiveStream(stream: ActiveStream) {
    if (activeStreamRef.current?.assistantId !== stream.assistantId) return;
    activeStreamRef.current = null;
    abortControllerRef.current = null;
    setActiveStream(null);
  }

  function stopStreaming() {
    const stream = activeStreamRef.current;
    if (!stream) return;

    updateMessage(stream.conversationId, stream.assistantId, (item) => ({
      ...item,
      status: 'stopped',
      durationMs: Date.now() - stream.startedAt,
    }));

    const controller = abortControllerRef.current;
    activeStreamRef.current = null;
    abortControllerRef.current = null;
    setActiveStream(null);
    controller?.abort();
  }

  async function startStream({
    conversationId,
    content,
    regenerate = false,
    replaceAssistantId,
  }: StartStreamOptions): Promise<void> {
    if (activeStreamRef.current) return;

    const now = new Date().toISOString();
    const assistantId = replaceAssistantId || createClientMessageId();
    const placeholder: Message = {
      id: assistantId,
      conversationId,
      role: 'assistant',
      content: '',
      status: 'pending',
      createdAt: now,
      model: null,
      durationMs: null,
      ttftMs: null,
    };

    queryClient.setQueryData<Message[]>(messagesKey(conversationId), (current = []) => {
      if (regenerate) {
        return current.map((item) =>
          item.id === assistantId ? { ...placeholder, createdAt: item.createdAt || now } : item,
        );
      }

      const userMessage: Message = {
        id: createClientMessageId(),
        conversationId,
        role: 'user',
        content,
        status: 'done',
        createdAt: now,
      };
      return [...current, userMessage, placeholder];
    });

    setFailures((current) => {
      const next = { ...current };
      delete next[assistantId];
      return next;
    });

    const controller = new AbortController();
    const stream: ActiveStream = {
      conversationId,
      assistantId,
      startedAt: Date.now(),
    };
    activeStreamRef.current = stream;
    abortControllerRef.current = controller;
    setActiveStream(stream);

    try {
      const result = await streamConversationMessage({
        conversationId,
        content,
        regenerate,
        signal: controller.signal,
        onMeta: (meta) => {
          if (activeStreamRef.current?.assistantId !== assistantId) return;
          updateMessage(conversationId, assistantId, (item) => ({
            ...item,
            status: 'streaming',
            model: meta.model,
          }));
        },
        onDelta: (delta) => {
          if (activeStreamRef.current?.assistantId !== assistantId) return;
          updateMessage(conversationId, assistantId, (item) => ({
            ...item,
            content: item.content + delta,
            status: 'streaming',
          }));
        },
      });

      if (activeStreamRef.current?.assistantId !== assistantId) return;
      updateMessage(conversationId, assistantId, (item) => ({
        ...item,
        id: result.messageId || item.id,
        status: result.status || 'done',
        durationMs: result.durationMs,
        ttftMs: result.ttftMs,
      }));
      setFailures((current) => {
        const next = { ...current };
        delete next[assistantId];
        return next;
      });
      setDraft((current) => (current === content ? '' : current));
      clearActiveStream(stream);
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) {
        updateMessage(conversationId, assistantId, (item) => ({
          ...item,
          status: 'stopped',
          durationMs: item.durationMs ?? Date.now() - stream.startedAt,
        }));
        clearActiveStream(stream);
        return;
      }

      const requestError = error instanceof StreamRequestError ? error : null;
      const failure: FailureInfo = {
        message: requestError?.message || '网络连接失败，请检查网络或服务状态后重试。',
        retryable: requestError?.retryable ?? true,
        content,
        conversationId,
      };
      updateMessage(conversationId, assistantId, (item) => ({
        ...item,
        status: 'error',
        durationMs: Date.now() - stream.startedAt,
      }));
      setFailures((current) => ({ ...current, [assistantId]: failure }));
      if (!regenerate) setDraft((current) => current || content);
      clearActiveStream(stream);
    }
  }

  async function handleSend(contentOverride?: string) {
    const sourceDraft = draft;
    const content = (contentOverride ?? sourceDraft).trim();
    if (
      !content ||
      content.length > 4000 ||
      activeStreamRef.current ||
      creatingConversationRef.current
    ) {
      return;
    }

    let conversationId = activeId;
    if (!conversationId) {
      creatingConversationRef.current = true;
      try {
        const conversation = await createMutation.mutateAsync(getConversationTitle(content));
        conversationId = conversation.id;
      } catch {
        message.error('会话创建失败，请检查服务连接后重试。');
        creatingConversationRef.current = false;
        return;
      }
      creatingConversationRef.current = false;
    }

    if (contentOverride === undefined) {
      setDraft((current) => (current === sourceDraft ? '' : current));
    }
    void startStream({ conversationId, content });
  }

  function handleSelectConversation(id: string) {
    if (id === activeId) {
      setDrawerOpen(false);
      return;
    }
    stopStreaming();
    setActiveId(id);
    setDrawerOpen(false);
  }

  async function handleCreateConversation() {
    if (createMutation.isPending || creatingConversationRef.current) return;
    stopStreaming();
    try {
      await createMutation.mutateAsync('新的经营会话');
    } catch {
      message.error('新建会话失败，请稍后重试。');
    }
  }

  async function handleDeleteConversation(id: string) {
    if (deletingId) return;
    if (id === activeId) stopStreaming();
    setDeletingId(id);
    try {
      await deleteConversation(id);
      const current = queryClient.getQueryData<Conversation[]>(conversationsKey) ?? conversations;
      const remaining = current.filter((conversation) => conversation.id !== id);
      queryClient.setQueryData(conversationsKey, remaining);
      queryClient.removeQueries({ queryKey: messagesKey(id), exact: true });
      if (id === activeId) setActiveId(remaining[0]?.id ?? null);
      message.success('会话已删除');
    } catch {
      message.error('删除失败，请稍后重试。');
    } finally {
      setDeletingId(null);
    }
  }

  function getPromptForAssistant(assistant: Message): string {
    const failure = failures[assistant.id];
    if (failure) return failure.content;
    const assistantIndex = messages.findIndex((item) => item.id === assistant.id);
    return findPreviousUserContent(messages, assistantIndex);
  }

  function handleRetry(assistant: Message) {
    if (!activeId || activeStreamRef.current) return;
    const content = getPromptForAssistant(assistant);
    if (!content) return;
    void startStream({
      conversationId: activeId,
      content,
      regenerate: true,
      replaceAssistantId: assistant.id,
    });
  }

  function handleRegenerate(assistant: Message) {
    if (!activeId || activeStreamRef.current) return;
    const content = getPromptForAssistant(assistant);
    if (!content) {
      message.warning('未找到对应的提问，暂时无法重新生成。');
      return;
    }
    void startStream({
      conversationId: activeId,
      content,
      regenerate: true,
      replaceAssistantId: assistant.id,
    });
  }

  const sidebar = (
    <ConversationSidebar
      conversations={conversations}
      activeId={activeId}
      loading={conversationsQuery.isLoading}
      loadFailed={conversationsQuery.isError && !conversationsQuery.data}
      creating={createMutation.isPending}
      deletingId={deletingId}
      onCreate={() => void handleCreateConversation()}
      onSelect={handleSelectConversation}
      onDelete={(id) => void handleDeleteConversation(id)}
      onRetryLoad={() => void conversationsQuery.refetch()}
    />
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-area">
          <Button
            type="text"
            className="mobile-menu-button"
            icon={<MenuOutlined />}
            onClick={() => setDrawerOpen(true)}
            aria-label="打开会话列表"
          />
          <div className="brand-logo" aria-hidden="true">
            <BarChartOutlined />
          </div>
          <div className="brand-copy">
            <div>
              <strong>店策</strong>
              <span>商家经营 Copilot</span>
            </div>
            <small>MERCHANT INTELLIGENCE</small>
          </div>
        </div>
        <div className="topbar-right">
          <Button
            type="text"
            icon={<BarChartOutlined />}
            onClick={() => navigate(ROUTE_PATH.analytics)}
          >
            经营分析
          </Button>
          <span className="online-status">
            <i />
            经营助手在线
          </span>
          <span className="topbar-divider" />
          <Avatar size={34} className="merchant-avatar">
            商
          </Avatar>
          <span className="merchant-label">商家工作台</span>
        </div>
      </header>

      <div className="workspace">
        <aside className="desktop-sidebar">{sidebar}</aside>
        <Drawer
          className="mobile-sidebar-drawer"
          placement="left"
          width={286}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          closable={false}
          styles={{ body: { padding: 0 } }}
        >
          {sidebar}
        </Drawer>

        <main className="chat-panel">
          <div className="chat-context-bar">
            <div className="context-copy">
              <div className="context-title">
                <ThunderboltFilled />
                <h2>{activeConversation?.title || '新的经营会话'}</h2>
              </div>
              <p>围绕商品、订单与营销，给你清晰可执行的经营建议</p>
            </div>
            <Tag icon={<SafetyCertificateOutlined />} className="specialist-tag">
              电商经营专用
            </Tag>
          </div>

          <div className="messages-scroll" ref={messageScrollRef}>
            <div className="messages-container" aria-live="polite">
              {messagesQuery.isLoading && activeId && (
                <div className="messages-loading">
                  <Skeleton active avatar paragraph={{ rows: 3 }} />
                  <Skeleton active avatar paragraph={{ rows: 2 }} />
                </div>
              )}

              {messagesQuery.isError && activeId && (
                <Alert
                  type="error"
                  showIcon
                  message="消息加载失败"
                  description="暂时无法读取这段会话，请重新加载。"
                  action={
                    <Button size="small" onClick={() => void messagesQuery.refetch()}>
                      重新加载
                    </Button>
                  }
                />
              )}

              {!messagesQuery.isLoading && !messagesQuery.isError && messages.length === 0 && (
                <Welcome
                  disabled={Boolean(activeStream)}
                  onSelect={(question) => void handleSend(question)}
                />
              )}

              {!messagesQuery.isError &&
                messages.map((item) => (
                  <MessageBubble
                    key={item.id}
                    message={item}
                    error={failures[item.id]}
                    canRegenerate={
                      !activeStream &&
                      item.role === 'assistant' &&
                      lastMessage?.id === item.id &&
                      item.status !== 'error' &&
                      item.status !== 'failed'
                    }
                    onRetry={handleRetry}
                    onRegenerate={handleRegenerate}
                  />
                ))}
            </div>
          </div>

          <Composer
            value={draft}
            disabled={createMutation.isPending || messagesQuery.isLoading}
            isStreaming={Boolean(activeStream)}
            onChange={setDraft}
            onSend={() => void handleSend()}
            onStop={stopStreaming}
          />
        </main>
      </div>
    </div>
  );
}
