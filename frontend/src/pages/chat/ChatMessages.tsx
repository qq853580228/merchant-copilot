import { Alert, Button, Checkbox, Skeleton } from 'antd';
import type { RefObject, UIEvent } from 'react';
import type { Virtualizer } from '@tanstack/react-virtual';
import { MessageBubble } from '@/components/MessageBubble';
import { Welcome } from '@/components/Welcome';
import type { Message } from '@/types';
import type {
  ActiveStream,
  FailureInfo,
  MessageDisplayItem,
  MessageSelectMode,
} from './messages';

interface ChatMessagesProps {
  scrollRef: RefObject<HTMLDivElement>;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  activeId: string | null;
  messages: Message[];
  loading: boolean;
  loadFailed: boolean;
  onReload: () => void;
  displayItems: MessageDisplayItem[];
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  messageGroupMap: Map<string, string[]>;
  selectMode: MessageSelectMode | null;
  selectedMessageIds: Set<string>;
  failures: Record<string, FailureInfo>;
  activeStream: ActiveStream | null;
  onRetry: (message: Message) => void;
  onRegenerate: (message: Message) => void;
  onShare: (message: Message) => void;
  onDelete: (message: Message) => void;
  onToggleSelect: (messageId: string, groupIds: string[]) => void;
  onSelectSuggestion: (question: string) => void;
}

export function ChatMessages({
  scrollRef,
  onScroll,
  activeId,
  messages,
  loading,
  loadFailed,
  onReload,
  displayItems,
  virtualizer,
  messageGroupMap,
  selectMode,
  selectedMessageIds,
  failures,
  activeStream,
  onRetry,
  onRegenerate,
  onShare,
  onDelete,
  onToggleSelect,
  onSelectSuggestion,
}: ChatMessagesProps) {
  return (
    <div className="messages-scroll" ref={scrollRef} onScroll={onScroll}>
      <div className="messages-container" aria-live="polite">
        {loading && activeId && (
          <div className="messages-loading">
            <Skeleton active avatar paragraph={{ rows: 3 }} />
            <Skeleton active avatar paragraph={{ rows: 2 }} />
          </div>
        )}

        {loadFailed && activeId && (
          <Alert
            type="error"
            showIcon
            message="消息加载失败"
            description="暂时无法读取这段会话，请重新加载。"
            action={
              <Button size="small" onClick={onReload}>
                重新加载
              </Button>
            }
          />
        )}

        {!loading && !loadFailed && messages.length === 0 && (
          <Welcome disabled={Boolean(activeStream)} onSelect={onSelectSuggestion} />
        )}

        {!loadFailed && messages.length > 0 && (
          <div className="virtual-message-list" style={{ height: `${virtualizer.getTotalSize()}px` }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const display = displayItems[virtualRow.index];
              if (!display) return null;
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  className="virtual-message-row"
                  style={{ transform: `translateY(${virtualRow.start}px)` }}
                >
                  {display.type === 'deleted' ? (
                    <div className="message-deletion-divider">
                      你删除了 {display.count} 条消息
                    </div>
                  ) : (
                    (() => {
                      const item = display.message;
                      const groupIds = messageGroupMap.get(item.id) ?? [item.id];
                      const checked =
                        selectMode === 'delete'
                          ? selectedMessageIds.has(item.id)
                          : groupIds.length > 0 &&
                            groupIds.every((id) => selectedMessageIds.has(id));
                      return selectMode ? (
                        <div className={`share-select-row ${checked ? 'is-checked' : ''}`}>
                          <Checkbox
                            className="share-select-checkbox"
                            checked={checked}
                            aria-label={
                              selectMode === 'delete' ? '选择要删除的消息' : '选择这组问答'
                            }
                            onChange={() => onToggleSelect(item.id, groupIds)}
                          />
                          <MessageBubble
                            message={item}
                            error={failures[item.id]}
                            canRegenerate={false}
                            onRetry={onRetry}
                            onRegenerate={onRegenerate}
                          />
                        </div>
                      ) : (
                        <MessageBubble
                          message={item}
                          error={failures[item.id]}
                          canRegenerate={
                            !activeStream &&
                            item.role === 'assistant' &&
                            item.status !== 'pending' &&
                            item.status !== 'streaming' &&
                            item.status !== 'error' &&
                            item.status !== 'failed'
                          }
                          onRetry={onRetry}
                          onRegenerate={onRegenerate}
                          onShare={onShare}
                          onDelete={onDelete}
                        />
                      );
                    })()
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
