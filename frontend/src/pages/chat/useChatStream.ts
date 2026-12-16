import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  resumeConversationStream,
  streamConversationMessage,
  StreamRequestError,
  requestStopMessage,
} from '@/api/client';
import { createClientMessageId } from '@/utils/chat';
import { useConversationStatusStore } from '@/store/conversationStatus';
import {
  appendStreamingContent,
  deleteStreamingContent,
  getStreamingContent,
} from '@/store/streamingMessage';
import type { Message, MessagePage } from '@/types';
import {
  conversationsKey,
  isAbortError,
  messagesKey,
  type ActiveStream,
  type FailureInfo,
  type StartStreamOptions,
} from './messages';

interface UseChatStreamOptions {
  activeId: string | null;
  /** 流式输出成功：发送时输入框已清空，页面只需丢弃待回显的暂存内容 */
  onRequestSucceeded: (content: string, regenerate: boolean) => void;
  /** 流式输出失败：由页面回显发送时清空的正文与附件，方便用户修改后重试 */
  onRequestFailed: (content: string, regenerate: boolean) => void;
}

/**
 * 流式增量的合并刷新间隔（rAF 驱动，约 30fps 上限）。
 * chunk 先缓冲、按此间隔批量回写：突发到达的多个 chunk 合并为一次渲染，
 * 渲染频率封顶。流式内容已隔离到独立 store（每次只重渲染流式那一行），
 * 成本允许更细的粒度——文字渐显的逐字观感依赖它，调大会让一批字
 * 同时挂载、同时渐显，打字机级联感被掩盖。
 * 用 rAF 而非 setTimeout：不产生定时器任务，且刷新与绘制同帧对齐。
 */
const STREAM_FLUSH_INTERVAL_MS = 32;

interface PendingStreamDelta {
  conversationId: string;
  messageId: string;
  content: string;
  reasoning: string;
}

export function useChatStream({
  activeId,
  onRequestSucceeded,
  onRequestFailed,
}: UseChatStreamOptions) {
  const queryClient = useQueryClient();
  const [activeStream, setActiveStream] = useState<ActiveStream | null>(null);
  const [failures, setFailures] = useState<Record<string, FailureInfo>>({});
  const activeStreamRef = useRef<ActiveStream | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  /** 尚未回写的流式正文/思考增量，按 STREAM_FLUSH_INTERVAL_MS 批量合并 */
  const pendingDeltaRef = useRef<PendingStreamDelta | null>(null);
  const flushFrameRef = useRef<number | null>(null);
  const lastFlushAtRef = useRef(0);

  useEffect(() => {
    return () => {
      // 卸载（跳转看板等页面）时软断开：服务端继续后台生成，回到会话可续接
      const stream = activeStreamRef.current;
      if (stream) detachStream(stream);
      // 兜底：孤立缓冲（正常都随流终止落库）也要落库，避免卸载瞬间丢字
      finalizeResidualStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateMessage(
    conversationId: string,
    messageId: string,
    updater: (message: Message) => Message,
  ) {
    queryClient.setQueryData<MessagePage>(messagesKey(conversationId), (current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) => (item.id === messageId ? updater(item) : item)),
          }
        : current,
    );
  }

  /**
   * 立即把缓冲的增量写入流式内容 store（取消待执行的刷新帧）。
   * 流式期间正文不进 React Query：写 store 只有订阅中的那条消息行重渲染，
   * 避免每个 delta 把 ChatPage 整页重渲染一遍（流式卡顿的最大来源）。
   */
  function flushPendingDeltas() {
    if (flushFrameRef.current !== null) {
      window.cancelAnimationFrame(flushFrameRef.current);
      flushFrameRef.current = null;
    }
    const pending = pendingDeltaRef.current;
    if (!pending) return;
    pendingDeltaRef.current = null;
    lastFlushAtRef.current = performance.now();
    if (!pending.content && !pending.reasoning) return;
    appendStreamingContent(pending.messageId, {
      content: pending.content,
      reasoning: pending.reasoning,
    });
  }

  /**
   * 终止路径专用：冲刷缓冲 → 把 store 里累积的完整正文一次性回写查询缓存 → 删除条目。
   * 各终止路径（完成/停止/失败/断开/卸载）必须先调它再写终态，避免丢字或正文留空。
   */
  function finalizeStreamContent(conversationId: string, messageId: string) {
    flushPendingDeltas();
    const entry = getStreamingContent(messageId);
    if (entry && (entry.content || entry.reasoning)) {
      updateMessage(conversationId, messageId, (item) => ({
        ...item,
        content: entry.content || item.content,
        reasoning: entry.reasoning || item.reasoning,
        // 只把 pending 提升为 streaming，绝不把终态改回生成中
        ...(item.status === 'pending' ? { status: 'streaming' } : {}),
      }));
    }
    deleteStreamingContent(messageId);
  }

  /** 兜底：上一条流若残留未终止的缓冲，按其目标消息落库 */
  function finalizeResidualStream() {
    const residual = pendingDeltaRef.current;
    if (residual) finalizeStreamContent(residual.conversationId, residual.messageId);
  }

  /**
   * 缓冲流式增量并按间隔节流回写：同一批到达的 chunk 合并成一次渲染，
   * 渲染频率封顶为 1/STREAM_FLUSH_INTERVAL_MS，避免每个 SSE 消息都全量重渲染。
   */
  function enqueueStreamDelta(
    conversationId: string,
    messageId: string,
    delta: { content?: string; reasoning?: string },
  ) {
    const pending = pendingDeltaRef.current;
    if (pending && pending.conversationId === conversationId && pending.messageId === messageId) {
      pending.content += delta.content ?? '';
      pending.reasoning += delta.reasoning ?? '';
    } else {
      // 正常流程终止时已冲刷，走到这里只可能是异常残留，直接以新流为准
      pendingDeltaRef.current = {
        conversationId,
        messageId,
        content: delta.content ?? '',
        reasoning: delta.reasoning ?? '',
      };
    }
    if (flushFrameRef.current !== null) return;
    const tick = () => {
      flushFrameRef.current = null;
      if (performance.now() - lastFlushAtRef.current >= STREAM_FLUSH_INTERVAL_MS) {
        flushPendingDeltas();
      } else {
        // 间隔未到：下一帧再判（rAF 在隐藏标签页自动暂停，后台不空转）
        flushFrameRef.current = window.requestAnimationFrame(tick);
      }
    };
    flushFrameRef.current = window.requestAnimationFrame(tick);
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

    // 先把 store 正文回写查询缓存再写「已停止」，保证停止前收到的字不丢
    finalizeStreamContent(stream.conversationId, stream.assistantId);
    stream.stoppedByUser = true;
    updateMessage(stream.conversationId, stream.assistantId, (item) => ({
      ...item,
      status: 'stopped',
      durationMs: Date.now() - stream.startedAt,
    }));

    const controller = abortControllerRef.current;
    activeStreamRef.current = null;
    abortControllerRef.current = null;
    setActiveStream(null);
    // 用户主动停止：生成结束且用户正在查看，摘除转圈、不亮红点
    useConversationStatusStore.getState().clearGenerating(stream.conversationId);

    // 先让服务端记录「用户主动停止」，再中断 SSE；请求失败也要中断连接
    const stopRequest = stream.serverMessageId
      ? requestStopMessage(stream.conversationId, stream.serverMessageId).catch(() => undefined)
      : Promise.resolve();
    void stopRequest.finally(() => controller?.abort());
  }

  /**
   * 软断开：切换会话/离开页面时只断开本地 SSE，不调用停止接口。
   * 服务端继续后台生成完整回答，消息保持 streaming 状态以便回到会话时自动续接；
   * 生成中会话保持转圈（generatingIds 持久化），由轮询确认生成完成后才亮未读红点。
   */
  function detachStream(stream: ActiveStream) {
    if (activeStreamRef.current?.assistantId !== stream.assistantId) return;
    stream.detached = true;
    // 断开即落库：离开期间查询缓存持有完整正文，回到会话再由续接逻辑从头重放
    finalizeStreamContent(stream.conversationId, stream.assistantId);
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
    model,
    replaceAssistantId,
    targetMessageId,
    attachments: pendingAttachments = [],
    thinking: deepThinking = false,
  }: StartStreamOptions): Promise<void> {
    if (activeStreamRef.current) return;
    // 兜底落库上一条流可能残留的缓冲（正常终止时已落库）；新流首个增量立即上屏
    finalizeResidualStream();
    lastFlushAtRef.current = 0;

    const now = new Date().toISOString();
    const assistantId = replaceAssistantId || createClientMessageId();
    // 重新生成复用消息 id：清掉上一世可能残留的流式条目，避免正文拼接错乱
    deleteStreamingContent(assistantId);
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
      reasoningMs: null,
      reasoning: deepThinking ? '' : null,
    };

    queryClient.setQueryData<MessagePage>(messagesKey(conversationId), (current) => {
      const page: MessagePage = current ?? { items: [], hasMore: false, nextCursor: null };
      if (regenerate) {
        // 重新生成某一轮：只原地覆盖目标回复，该轮之后的消息全部保留
        const targetIndex = page.items.findIndex((item) => item.id === assistantId);
        if (targetIndex === -1) return { ...page, items: [...page.items, placeholder] };
        const target = page.items[targetIndex];
        const items = [...page.items];
        items[targetIndex] = { ...placeholder, createdAt: target.createdAt || now };
        return { ...page, items };
      }

      const userMessage: Message = {
        id: createClientMessageId(),
        conversationId,
        role: 'user',
        content,
        status: 'done',
        createdAt: now,
        attachments: pendingAttachments.length ? pendingAttachments : undefined,
      };
      return { ...page, items: [...page.items, userMessage, placeholder] };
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
    // 标记生成中（持久化）：切走/刷新后侧边栏仍展示转圈，直到轮询或流回调确认终态
    useConversationStatusStore.getState().markGenerating(conversationId);

    try {
      const result = await streamConversationMessage({
        conversationId,
        content,
        regenerate,
        model,
        messageId: regenerate ? targetMessageId : undefined,
        attachmentIds: regenerate ? undefined : pendingAttachments.map((item) => item.id),
        thinking: deepThinking,
        signal: controller.signal,
        onMeta: (meta) => {
          if (activeStreamRef.current?.assistantId !== assistantId) return;
          // 记录服务端消息 id，供「停止」时先标记停止意图
          stream.serverMessageId = meta.messageId;
          const persistedUserId = meta.userMessageId;
          if (persistedUserId) {
            // 用户消息先以临时 id 入列，拿到服务端 id 后替换，避免删除/分享时引用不存在的 id
            queryClient.setQueryData<MessagePage>(messagesKey(conversationId), (current) => {
              if (!current) return current;
              const assistantIndex = current.items.findIndex((item) => item.id === assistantId);
              if (assistantIndex <= 0) return current;
              const previous = current.items[assistantIndex - 1];
              if (!previous || previous.role !== 'user' || previous.id === persistedUserId) {
                return current;
              }
              const items = [...current.items];
              items[assistantIndex - 1] = { ...previous, id: persistedUserId };
              return { ...current, items };
            });
          }
          updateMessage(conversationId, assistantId, (item) => ({
            ...item,
            status: 'streaming',
            model: meta.model,
            // RAG 引用随 meta 一次性到达；空数组（未开启 RAG / 未命中）不覆盖已有值
            ...(meta.references?.length ? { references: meta.references } : {}),
          }));
        },
        onReasoning: (reasoning) => {
          if (activeStreamRef.current?.assistantId !== assistantId) return;
          enqueueStreamDelta(conversationId, assistantId, { reasoning });
        },
        onDelta: (delta) => {
          if (activeStreamRef.current?.assistantId !== assistantId) return;
          if (delta.length > 0) {
            performance.mark('sse-first-chunk');
          }
          enqueueStreamDelta(conversationId, assistantId, { content: delta });
        },
      });

      if (activeStreamRef.current?.assistantId !== assistantId) return;
      // 流结束：先把 store 正文回写查询缓存再写终态，保证尾部内容完整
      finalizeStreamContent(conversationId, assistantId);
      updateMessage(conversationId, assistantId, (item) => ({
        ...item,
        id: result.messageId || item.id,
        status: result.status || 'done',
        durationMs: result.durationMs,
        ttftMs: result.ttftMs,
        reasoningMs: result.reasoningMs,
      }));
      setFailures((current) => {
        const next = { ...current };
        delete next[assistantId];
        return next;
      });
      onRequestSucceeded(content, regenerate);
      clearActiveStream(stream);
      // 本地挂载期间正常完成：摘除转圈（用户正在查看，不亮红点）
      useConversationStatusStore.getState().clearGenerating(conversationId);
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) {
        if (stream.detached) {
          // 软断开：服务端仍在生成，保留 streaming 状态供回到会话时续接，不写终态
          clearActiveStream(stream);
          return;
        }
        // 中断前把 store 正文回写查询缓存，保留停止/完成前已生成的正文
        finalizeStreamContent(conversationId, assistantId);
        // 用户点击停止时保留「已停止」；刷新/卸载等被动中断按完成保存，避免误标
        updateMessage(conversationId, assistantId, (item) => ({
          ...item,
          status: stream.stoppedByUser ? 'stopped' : 'done',
          durationMs: item.durationMs ?? Date.now() - stream.startedAt,
        }));
        clearActiveStream(stream);
        return;
      }

      // 流已被停止/软断开接管：不再回写失败状态，也避免把旧会话草稿回显到新会话
      if (activeStreamRef.current?.assistantId !== assistantId) return;

      // store 正文回写查询缓存后再写失败态，保留失败前已生成的正文
      finalizeStreamContent(conversationId, assistantId);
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
      onRequestFailed(content, regenerate);
      clearActiveStream(stream);
      // 请求失败即生成未发生：摘除转圈
      useConversationStatusStore.getState().clearGenerating(conversationId);
    }
  }

  /**
   * 刷新/重进会话后，对仍处于 streaming 状态的助手消息续接后台生成：
   * 服务端重放事件缓冲区并续推实时 chunk，前端表现与首次发送一致。
   */
  async function resumeStream(conversationId: string, serverMessageId: string): Promise<void> {
    if (activeStreamRef.current) return;
    // 兜底落库残留缓冲；清掉本条消息的流式条目（随后下方从头重放）；续接首个增量立即上屏
    finalizeResidualStream();
    deleteStreamingContent(serverMessageId);
    lastFlushAtRef.current = 0;

    const controller = new AbortController();
    const stream: ActiveStream = {
      conversationId,
      assistantId: serverMessageId,
      startedAt: Date.now(),
      serverMessageId,
    };
    activeStreamRef.current = stream;
    abortControllerRef.current = controller;
    setActiveStream(stream);
    // 刷新恢复/回到生成中会话：确保存在转圈标记（持久化集合可能已含此 id，幂等）
    useConversationStatusStore.getState().markGenerating(conversationId);

    // 服务端流式期间不落库正文，缓冲区从头重放；清掉可能残留的旧内容避免拼接重复
    updateMessage(conversationId, serverMessageId, (item) => ({
      ...item,
      content: '',
      reasoning: item.reasoning ?? null,
      status: 'streaming',
    }));

    try {
      const result = await resumeConversationStream({
        conversationId,
        signal: controller.signal,
        onMeta: (meta) => {
          if (activeStreamRef.current?.assistantId !== serverMessageId) return;
          updateMessage(conversationId, serverMessageId, (item) => ({
            ...item,
            status: 'streaming',
            model: meta.model || item.model,
            ...(meta.references?.length ? { references: meta.references } : {}),
          }));
        },
        onReasoning: (reasoning) => {
          if (activeStreamRef.current?.assistantId !== serverMessageId) return;
          enqueueStreamDelta(conversationId, serverMessageId, { reasoning });
        },
        onDelta: (delta) => {
          if (activeStreamRef.current?.assistantId !== serverMessageId) return;
          if (delta.length > 0) {
            performance.mark('sse-first-chunk');
          }
          enqueueStreamDelta(conversationId, serverMessageId, { content: delta });
        },
      });

      if (activeStreamRef.current?.assistantId !== serverMessageId) return;
      // 续接结束：先把 store 正文回写查询缓存再写终态/回源，保证尾部内容完整
      finalizeStreamContent(conversationId, serverMessageId);

      if (result) {
        updateMessage(conversationId, serverMessageId, (item) => ({
          ...item,
          id: result.messageId || item.id,
          status: result.status || 'done',
          durationMs: result.durationMs,
          ttftMs: result.ttftMs,
          reasoningMs: result.reasoningMs,
        }));
        clearActiveStream(stream);
        useConversationStatusStore.getState().clearGenerating(conversationId);
        void queryClient.invalidateQueries({ queryKey: conversationsKey });
      } else {
        // 服务端已无进行中任务（生成恰好结束/缓冲过期）：拉落库终态兜底
        clearActiveStream(stream);
        useConversationStatusStore.getState().clearGenerating(conversationId);
        void queryClient.invalidateQueries({ queryKey: messagesKey(conversationId) });
      }
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) {
        // 用户停止时 stopStreaming 已标记 stopped；卸载等被动中断保持原状态由 refetch 纠正
        finalizeStreamContent(conversationId, serverMessageId);
        clearActiveStream(stream);
        if (!stream.stoppedByUser) {
          void queryClient.invalidateQueries({ queryKey: messagesKey(conversationId) });
        }
        return;
      }
      // 续流失败不给用户制造「发送失败」错觉：直接回源拉服务端状态
      finalizeStreamContent(conversationId, serverMessageId);
      clearActiveStream(stream);
      void queryClient.invalidateQueries({ queryKey: messagesKey(conversationId) });
    }
  }

  // URL 切换到其他会话时，软断开仍在旧会话上输出的流：
  // 服务端继续后台生成，旧会话在侧边栏展示未读红点，回到该会话时自动续接
  useEffect(() => {
    const stream = activeStreamRef.current;
    if (stream && stream.conversationId !== (activeId ?? '')) detachStream(stream);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  return { activeStream, activeStreamRef, failures, startStream, resumeStream, stopStreaming };
}
