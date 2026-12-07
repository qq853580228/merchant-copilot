import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { streamConversationMessage, StreamRequestError, requestStopMessage } from '@/api/client';
import { createClientMessageId } from '@/utils/chat';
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
  /** 流式输出成功：由页面负责清空与请求内容一致的草稿、重置附件 */
  onRequestSucceeded: (content: string, regenerate: boolean) => void;
  /** 流式输出失败：由页面负责回填草稿，方便用户重试 */
  onRequestFailed: (content: string, regenerate: boolean) => void;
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

  useEffect(() => {
    return () => abortControllerRef.current?.abort();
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

  function clearActiveStream(stream: ActiveStream) {
    if (activeStreamRef.current?.assistantId !== stream.assistantId) return;
    activeStreamRef.current = null;
    abortControllerRef.current = null;
    setActiveStream(null);
  }

  function stopStreaming() {
    const stream = activeStreamRef.current;
    if (!stream) return;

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

    // 先让服务端记录「用户主动停止」，再中断 SSE；请求失败也要中断连接
    const stopRequest = stream.serverMessageId
      ? requestStopMessage(stream.conversationId, stream.serverMessageId).catch(() => undefined)
      : Promise.resolve();
    void stopRequest.finally(() => controller?.abort());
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
      reasoningMs: null,
      reasoning: deepThinking ? '' : null,
    };

    queryClient.setQueryData<MessagePage>(messagesKey(conversationId), (current) => {
      const page: MessagePage = current ?? { items: [], hasMore: false, nextCursor: null };
      if (regenerate) {
        // 重新生成某一轮：保留该轮之前的消息，移除目标回复及其后的所有轮次
        const targetIndex = page.items.findIndex((item) => item.id === assistantId);
        if (targetIndex === -1) return { ...page, items: [...page.items, placeholder] };
        const target = page.items[targetIndex];
        return {
          ...page,
          items: [
            ...page.items.slice(0, targetIndex),
            { ...placeholder, createdAt: target.createdAt || now },
          ],
        };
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
          }));
        },
        onReasoning: (reasoning) => {
          if (activeStreamRef.current?.assistantId !== assistantId) return;
          updateMessage(conversationId, assistantId, (item) => ({
            ...item,
            reasoning: (item.reasoning ?? '') + reasoning,
            status: 'streaming',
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
        reasoningMs: result.reasoningMs,
      }));
      setFailures((current) => {
        const next = { ...current };
        delete next[assistantId];
        return next;
      });
      onRequestSucceeded(content, regenerate);
      clearActiveStream(stream);
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) {
        // 用户点击停止时保留「已停止」；刷新/卸载等被动中断按完成保存，避免误标
        updateMessage(conversationId, assistantId, (item) => ({
          ...item,
          status: stream.stoppedByUser ? 'stopped' : 'done',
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
      onRequestFailed(content, regenerate);
      clearActiveStream(stream);
    }
  }

  // URL 切换到其他会话时，停止仍在旧会话上输出的流
  useEffect(() => {
    const stream = activeStreamRef.current;
    if (stream && stream.conversationId !== (activeId ?? '')) stopStreaming();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  return { activeStream, activeStreamRef, failures, startStream, stopStreaming };
}
