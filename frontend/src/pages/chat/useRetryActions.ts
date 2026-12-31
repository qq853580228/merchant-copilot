import { useCallback, useRef, type RefObject } from 'react';
import type { Message } from '@/types';
import { findPreviousUserMessage } from '@/utils/chat';
import { toast } from '@/utils/toast';

type ChatStream = ReturnType<typeof import('./useChatStream').useChatStream>;

interface UseRetryActionsOptions {
  activeId: string | null;
  activeStreamRef: RefObject<ChatStream['activeStream'] | null>;
  /** 停止接口是否仍在途：期间不允许重新生成，否则服务端会把新一轮当成要停的那一轮取消 */
  stopping: boolean;
  startStream: ChatStream['startStream'];
  failures: ChatStream['failures'];
  visibleMessages: Message[];
  requestModel: string | undefined;
  thinking: boolean;
}

/**
 * 重试/重新生成（从 ChatPage 抽出，行为与原实现一致）：
 * 经 ref 读取最新的失败信息与可见消息，保持回调引用稳定（消息行 memo 依赖）。
 */
export function useRetryActions({
  activeId,
  activeStreamRef,
  stopping,
  startStream,
  failures,
  visibleMessages,
  requestModel,
  thinking,
}: UseRetryActionsOptions) {
  // 通过 ref 引用最新的 startStream，避免回调随每次渲染变化导致消息行重复渲染
  const startStreamRef = useRef(startStream);
  startStreamRef.current = startStream;

  /** 停止是否在途：同样走 ref，保持回调引用稳定（消息行 memo 依赖） */
  const stoppingRef = useRef(stopping);
  stoppingRef.current = stopping;

  /** 供重试/重新生成读取最新的失败信息与可见消息，保持回调引用稳定（消息行 memo 依赖） */
  const promptSourceRef = useRef({ failures, visibleMessages });
  promptSourceRef.current = { failures, visibleMessages };

  /** 重新生成/重试需要原提问：文件+文本组合的提问正文可能为空，附件也算有效提问 */
  const getPromptForAssistant = useCallback(
    (assistant: Message): { content: string; hasAttachments: boolean } => {
      const { failures, visibleMessages } = promptSourceRef.current;
      const failure = failures[assistant.id];
      const assistantIndex = visibleMessages.findIndex((item) => item.id === assistant.id);
      const previousUser = findPreviousUserMessage(visibleMessages, assistantIndex);
      return {
        content: failure ? failure.content : previousUser?.content ?? '',
        hasAttachments: Boolean(previousUser?.attachments?.length),
      };
    },
    [],
  );

  /** 生成中/停止中不允许发起新一轮：给出明确提示，避免点了没反应 */
  const canStartNewGeneration = useCallback((): boolean => {
    if (stoppingRef.current) {
      toast.warning('正在停止生成，请稍候');
      return false;
    }
    if (activeStreamRef.current) {
      toast.warning('对话生成中，请稍候');
      return false;
    }
    return true;
  }, [activeStreamRef]);

  const handleRetry = useCallback(
    (assistant: Message) => {
      if (!activeId || !canStartNewGeneration()) return;
      const { content, hasAttachments } = getPromptForAssistant(assistant);
      if (!content && !hasAttachments) return;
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
    [activeId, canStartNewGeneration, getPromptForAssistant, requestModel, thinking],
  );

  const handleRegenerate = useCallback(
    (assistant: Message) => {
      if (!activeId || !canStartNewGeneration()) return;
      const { content, hasAttachments } = getPromptForAssistant(assistant);
      if (!content && !hasAttachments) {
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
    [activeId, canStartNewGeneration, getPromptForAssistant, requestModel, thinking],
  );

  return { handleRetry, handleRegenerate };
}
