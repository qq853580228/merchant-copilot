import { useCallback, useRef, type RefObject } from 'react';
import type { Message } from '@/types';
import { findPreviousUserMessage } from '@/utils/chat';
import { toast } from '@/utils/toast';

type ChatStream = ReturnType<typeof import('./useChatStream').useChatStream>;

interface UseRetryActionsOptions {
  activeId: string | null;
  activeStreamRef: RefObject<ChatStream['activeStream'] | null>;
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
  startStream,
  failures,
  visibleMessages,
  requestModel,
  thinking,
}: UseRetryActionsOptions) {
  // 通过 ref 引用最新的 startStream，避免回调随每次渲染变化导致消息行重复渲染
  const startStreamRef = useRef(startStream);
  startStreamRef.current = startStream;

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

  const handleRetry = useCallback(
    (assistant: Message) => {
      if (!activeId || activeStreamRef.current) return;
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
    [activeId, activeStreamRef, getPromptForAssistant, requestModel, thinking],
  );

  const handleRegenerate = useCallback(
    (assistant: Message) => {
      if (!activeId || activeStreamRef.current) return;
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
    [activeId, activeStreamRef, getPromptForAssistant, requestModel, thinking],
  );

  return { handleRetry, handleRegenerate };
}
