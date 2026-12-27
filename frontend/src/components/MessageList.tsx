import { Checkbox } from 'antd';
import { memo, useCallback, useSyncExternalStore } from 'react';
import type { Message, MessageAttachment } from '@/types';
import type { FailureInfo, MessageDisplayItem, MessageSelectMode } from '@/pages/chat/messages';
import type { ToolCallEntry } from '@/pages/chat/ToolCallTrace';
import { getStreamingContent, subscribeStreamingContent } from '@/store/streamingMessage';
import { MessageBubble } from './MessageBubble';

const noop = () => undefined;

interface MessageListItemProps {
  /** 单条展示项：正常消息（含附件/文字分段）或折叠的删除痕迹 */
  display: MessageDisplayItem;
  /** 「一问一答」分组映射：勾选模式下用于整组联动选择 */
  messageGroupMap?: Map<string, string[]>;
  selectMode?: MessageSelectMode | null;
  selectedMessageIds?: Set<string>;
  /** 正在生成的助手消息 id：勾选模式下临时禁用该条选择 */
  streamingMessageId?: string | null;
  failures?: Record<string, FailureInfo>;
  /** 本地收集的 tool_call 轨迹（按助手消息 id 分组）；分享预览不传即不渲染 */
  toolCalls?: Record<string, ToolCallEntry[]>;
  /** 是否允许「重新生成」；分享预览等只读场景不传即为不允许 */
  canRegenerate?: (message: Message) => boolean;
  onToggleSelect?: (messageId: string, groupIds: string[]) => void;
  onRetry?: (message: Message) => void;
  onRegenerate?: (message: Message) => void;
  onShare?: (message: Message) => void;
  onDelete?: (message: Message) => void;
  /** footer 形态：分享页传 report-only（仅举报），分享预览传 none */
  footerMode?: 'full' | 'report-only' | 'none';
  /** 举报分类列表，分享页传精简列表 */
  reportCategories?: readonly string[];
  onPreviewAttachment?: (attachment: MessageAttachment) => void;
}

/**
 * 渲染单个消息展示项。
 * 被 ChatMessages（虚拟列表逐行渲染）与分享预览弹窗复用，保证两处的气泡展示逻辑一致。
 * memo + 上游稳定的 props：输入草稿、流式输出等页面级重渲染时，未变化的消息行跳过渲染。
 */
export const MessageListItem = memo(function MessageListItem({
  display,
  messageGroupMap,
  selectMode,
  selectedMessageIds,
  streamingMessageId,
  failures,
  toolCalls,
  canRegenerate,
  onToggleSelect,
  onRetry,
  onRegenerate,
  onShare,
  onDelete,
  footerMode = 'full',
  reportCategories,
  onPreviewAttachment,
}: MessageListItemProps) {
  /**
   * 流式正文存于独立 store（不进 React Query）：只有正在流式的这一行
   * 通过 useSyncExternalStore 随增量重渲染，ChatPage 等整页组件保持不动。
   * hooks 须位于 deleted 早返回之前。
   */
  const streamMessageId = display.type === 'message' ? display.message.id : null;
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      streamMessageId ? subscribeStreamingContent(streamMessageId, onStoreChange) : () => {},
    [streamMessageId],
  );
  const getSnapshot = useCallback(
    () => (streamMessageId ? getStreamingContent(streamMessageId) : null),
    [streamMessageId],
  );
  const streamContent = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  if (display.type === 'deleted') {
    return (
      <div className="message-deletion-divider">你删除了 {display.count} 条消息</div>
    );
  }

  const base = display.message;
  // store 有条目时以其为准（流式期间查询缓存正文尚未更新），否则回退到查询缓存
  const item: Message = streamContent
    ? {
        ...base,
        content: streamContent.content || base.content,
        reasoning: streamContent.reasoning || base.reasoning,
      }
    : base;
  const groupIds = messageGroupMap?.get(item.id) ?? [item.id];
  const toolEntries = item.role === 'assistant' ? toolCalls?.[item.id] : undefined;

  if (selectMode) {
    const answering =
      item.id === streamingMessageId ||
      (item.role === 'assistant' && (item.status === 'pending' || item.status === 'streaming'));
    // 生成中的回答不参与分享/删除勾选；分享模式下失败回答等不在可分享分组里的消息也不提供勾选
    const selectable =
      !answering && (selectMode !== 'share' || !messageGroupMap || messageGroupMap.has(item.id));
    const checked =
      selectMode === 'delete'
        ? Boolean(selectedMessageIds?.has(item.id))
        : groupIds.length > 0 && groupIds.every((id) => selectedMessageIds?.has(id));
    const visibleChecked = selectable && checked;
    return (
      <div className={`share-select-row ${visibleChecked ? 'is-checked' : ''}`}>
        <Checkbox
          className="share-select-checkbox"
          checked={visibleChecked}
          disabled={!selectable}
          aria-label={selectMode === 'delete' ? '选择要删除的消息' : '选择这组问答'}
          onChange={() => onToggleSelect?.(item.id, groupIds)}
        />
        <MessageBubble
          message={item}
          error={failures?.[item.id]}
          toolEntries={toolEntries}
          streamPhase={streamContent?.phase ?? null}
          streamReasoningActive={streamContent?.reasoningActive ?? false}
          canRegenerate={false}
          segment={display.segment}
          showFooter={false}
          onRetry={onRetry ?? noop}
          onRegenerate={onRegenerate ?? noop}
          onPreviewAttachment={onPreviewAttachment}
        />
      </div>
    );
  }

  return (
    <MessageBubble
      message={item}
      error={failures?.[item.id]}
      toolEntries={toolEntries}
      streamPhase={streamContent?.phase ?? null}
      streamReasoningActive={streamContent?.reasoningActive ?? false}
      canRegenerate={canRegenerate ? canRegenerate(item) : false}
      segment={display.segment}
      showFooter={display.showFooter}
      footerMode={footerMode}
      reportCategories={reportCategories}
      onRetry={onRetry ?? noop}
      onRegenerate={onRegenerate ?? noop}
      onShare={onShare}
      onDelete={onDelete}
      onPreviewAttachment={onPreviewAttachment}
    />
  );
});

interface MessageListProps extends Omit<MessageListItemProps, 'display'> {
  displayItems: MessageDisplayItem[];
}

/** 按展示项顺序渲染整段消息列表（分享预览等非虚拟列表场景） */
export function MessageList({ displayItems, ...rest }: MessageListProps) {
  return (
    <>
      {displayItems.map((display) => (
        <MessageListItem key={display.key} display={display} {...rest} />
      ))}
    </>
  );
}
