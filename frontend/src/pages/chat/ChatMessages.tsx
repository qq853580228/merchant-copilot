import { Alert, Button, Skeleton } from 'antd';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  type RefObject,
  type UIEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { measureElement as defaultMeasureElement, useVirtualizer } from '@tanstack/react-virtual';
import { MessageListItem } from '@/components/MessageList';
import { streamMeasureHook } from '@/store/streamingMessage';
import { Welcome } from '@/components/Welcome';
import type { Message, MessageAttachment } from '@/types';
import type {
  ActiveStream,
  FailureInfo,
  MessageDisplayItem,
  MessageSelectMode,
} from './messages';
import type { ToolCallEntry } from './ToolCallTrace';
import '@/styles/ai-widgets.css';

interface ChatMessagesProps {
  scrollRef: RefObject<HTMLDivElement>;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  activeId: string | null;
  messages: Message[];
  loading: boolean;
  loadFailed: boolean;
  onReload: () => void;
  displayItems: MessageDisplayItem[];
  messageGroupMap: Map<string, string[]>;
  selectMode: MessageSelectMode | null;
  selectedMessageIds: Set<string>;
  failures: Record<string, FailureInfo>;
  activeStream: ActiveStream | null;
  toolCalls: Record<string, ToolCallEntry[]>;
  onRetry: (message: Message) => void;
  onRegenerate: (message: Message) => void;
  onShare: (message: Message) => void;
  onDelete: (message: Message) => void;
  onToggleSelect: (messageId: string, groupIds: string[]) => void;
  onSelectSuggestion: (question: string) => void;
  onPreviewAttachment?: (attachment: MessageAttachment) => void;
}

/**
 * 向上翻页的视口锚定窗口（ms）：插入更早消息后总高度会变两次（先按估算行高
 * 插入、再被虚拟列表测出真实行高），每次都要按增量补偿 scrollTop。正常情况
 * 一两帧内就稳定，窗口只作兜底，避免观察器长期占用滚动控制权。
 */
const PREPEND_ANCHOR_MS = 300;

/** 聊天气泡形状的加载骨架：与真实消息布局一致，避免加载前后跳动 */
function BubbleSkeleton() {
  return (
    <div className="messages-loading" aria-label="消息加载中">
      <div className="bubble-skeleton is-assistant">
        <Skeleton.Avatar active size={32} shape="square" />
        <div className="bubble-skeleton-body">
          <Skeleton active title={false} paragraph={{ rows: 3, width: ['92%', '76%', '58%'] }} />
        </div>
      </div>
      <div className="bubble-skeleton is-user">
        <div className="bubble-skeleton-body">
          <Skeleton active title={false} paragraph={{ rows: 2, width: ['68%', '45%'] }} />
        </div>
      </div>
    </div>
  );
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
  messageGroupMap,
  selectMode,
  selectedMessageIds,
  failures,
  activeStream,
  toolCalls,
  onRetry,
  onRegenerate,
  onShare,
  onDelete,
  onToggleSelect,
  onSelectSuggestion,
  onPreviewAttachment,
}: ChatMessagesProps) {
  // 列表渲染性能埋点：消息行真正渲染后记录
  useEffect(() => {
    if (displayItems.length > 0) {
      performance.mark('chat-list-render');
    }
  }, [displayItems]);

  // 展示列表中最后一条 AI 回答：仅它允许重新生成（取 id 保证回调引用稳定）
  let lastAssistantId: string | null = null;
  for (let index = displayItems.length - 1; index >= 0; index -= 1) {
    const item = displayItems[index];
    if (item.type === 'message' && item.message.role === 'assistant') {
      lastAssistantId = item.message.id;
      break;
    }
  }

  // 仅最后一条未终结的 AI 回答允许重新生成；保持引用稳定以避免气泡重复渲染
  const canRegenerateMessage = useCallback(
    (message: Message) =>
      !activeStream &&
      message.id === lastAssistantId &&
      message.role === 'assistant' &&
      message.status !== 'pending' &&
      message.status !== 'streaming' &&
      message.status !== 'error' &&
      message.status !== 'failed',
    [activeStream, lastAssistantId],
  );

  /** 每行最近一次实测行高（key → px）：换 id 补种与未测量行估算的依据 */
  const rowSizeCacheRef = useRef(new Map<string, number>());
  /** 最近一次已提交的展示项：下一轮渲染据此识别「同一条消息换了 id」 */
  const prevDisplayItemsRef = useRef<MessageDisplayItem[] | null>(null);
  /** 上一轮提交时的滚动容器总高度：向上翻页时作为插入前的高度基准 */
  const lastScrollHeightRef = useRef<number | null>(null);
  /** 向上翻页锚定：高度基准随每次变化前移，按增量补偿 scrollTop */
  const prependAnchorRef = useRef<{ height: number } | null>(null);
  /** 结束当前「向上翻页锚定」的回调（切换会话/卸载时调用） */
  const stopPrependAnchorRef = useRef<(() => void) | null>(null);
  /** 补偿 scrollTop 后强制一次重渲染：可视区间按新偏移重算，否则会画错行 */
  const [, remeasureRange] = useReducer((version: number) => version + 1, 0);

  /**
   * 换 id 补种：消息 id 本地临时 id → 服务端 id（发送后 onMeta、流式结束回源）
   * 会让展示 key 变化，虚拟列表按新 key 查不到行高就退回估算值，总高度瞬间
   * 塌掉，浏览器随即钳制 scrollTop——阅读位置被拽走（表现为「滚回发送时的位置」）。
   * 必须在 useVirtualizer 之前补种：本轮 measurements（含 estimateSize）在 hook
   * 内构建，先写入旧行高，新 key 一开始就拿到正确值——总高度不塌、不触发钳制，
   * 也不会让 TanStack 按「估算→实测」的假 delta 去平移滚动位置。
   * 换 id 不改变行顺序，按 index 对齐；纯 ref 写入，重复渲染/渲染中止均无副作用。
   */
  const prevItems = prevDisplayItemsRef.current;
  if (prevItems && prevItems.length === displayItems.length) {
    for (let index = 0; index < displayItems.length; index += 1) {
      const prev = prevItems[index];
      const curr = displayItems[index];
      if (
        prev?.type === 'message' &&
        curr?.type === 'message' &&
        prev.key !== curr.key &&
        prev.message.createdAt === curr.message.createdAt &&
        prev.message.role === curr.message.role
      ) {
        const size = rowSizeCacheRef.current.get(prev.key);
        if (size !== undefined) rowSizeCacheRef.current.set(curr.key, size);
      }
    }
  }

  // 长会话只渲染可视区域附近的消息，避免 Markdown 全量渲染导致滚动卡顿。
  // 虚拟列表放在列表组件内：流式消息长高触发的测量重渲染只落到这里，
  // 不再牵连 ChatPage 整页组件（流式期间的固定渲染开销）。
  const virtualizer = useVirtualizer({
    count: displayItems.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => {
      const display = displayItems[index];
      const cached = display ? rowSizeCacheRef.current.get(display.key) : undefined;
      if (cached !== undefined) return cached;
      return display?.type === 'deleted' ? 48 : 160;
    },
    overscan: 4,
    getItemKey: (index) => displayItems[index]?.key ?? index,
    // 包一层统一记录行高：挂载 ref 与 ResizeObserver 两条测量路径都经过这里，
    // 流式长高发生在 ResizeObserver 分支，只包 ref 会漏掉增长后的高度
    measureElement: (node, entry, instance) => {
      const size = defaultMeasureElement(node, entry, instance);
      const key = (node as HTMLDivElement).dataset.key;
      if (key && node.isConnected) rowSizeCacheRef.current.set(key, size);
      return size;
    },
  });
  // 规则：程序性滚动不得改变滚动位置。关闭 TanStack 行高变化时的启发式滚动
  // 补偿——它把「视口内这一行长高」也按「上方内容变高」平移视口，阅读模式下
  // 会把正在读的内容顶走。位置只由贴底钩子、浏览器滚动锚定与用户滚动决定
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = () => false;

  /**
   * 向上翻页的视口锚定：头部插入更早的消息后，列表总高度会分两次变化——先按
   * 估算行高插入，再被虚拟列表测出真实行高。每次变化都按增量补偿 scrollTop，
   * 视口里正在读的内容才会原地不动；补偿还要赶在绘制前完成，用户才看不到闪动。
   *
   * 补偿后必须同步重算可视区间：当前挂载的行是按补偿前的偏移算出来的，
   * 不重算这一帧就会画出空白或错位的行。
   * - 插入当帧：在布局效果里补偿 + 普通状态更新，React 会在绘制前同步 flush；
   * - 尺寸观察器回调：本身就在布局后、绘制前，用 flushSync 立即渲染。
   * 用户主动滚动（滚轮/触摸/按住内容区）立即结束锚定，把滚动交还给用户。
   */
  function startPrependAnchor(container: HTMLElement) {
    stopPrependAnchorRef.current?.();

    /** 按总高度增量补偿 scrollTop，返回本次是否发生了补偿 */
    const compensate = () => {
      const anchor = prependAnchorRef.current;
      if (!anchor) return false;
      const next = container.scrollHeight;
      const delta = next - anchor.height;
      if (delta === 0) return false;
      anchor.height = next;
      container.scrollTop += delta;
      return true;
    };

    // 插入当帧先按估算高度补一次（实测行高此时还没回写）
    if (compensate()) remeasureRange();

    let observer: ResizeObserver | null = null;
    let timer = 0;
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      observer?.disconnect();
      window.clearTimeout(timer);
      container.removeEventListener('wheel', stop);
      container.removeEventListener('touchmove', stop);
      container.removeEventListener('pointerdown', stop);
      if (stopPrependAnchorRef.current === stop) stopPrependAnchorRef.current = null;
    };

    const content = container.firstElementChild;
    if (content) {
      observer = new ResizeObserver(() => {
        // 实测行高回写改变了总高度：补偿与重算都必须在绘制前完成
        if (compensate()) flushSync(() => remeasureRange());
      });
      observer.observe(content);
    }
    stopPrependAnchorRef.current = stop;
    timer = window.setTimeout(stop, PREPEND_ANCHOR_MS);
    container.addEventListener('wheel', stop, { passive: true });
    container.addEventListener('touchmove', stop, { passive: true });
    container.addEventListener('pointerdown', stop, { passive: true });
  }

  /**
   * 识别向上翻页并锚定视口（见 startPrependAnchor）。
   * 必须放在布局效果里：插入已提交、绘制之前，补偿过程才不会被看到。
   * 判定用 head 变化 + 尾部不变，兼容「删除/重新生成/流式新增」等其他变更。
   */
  useLayoutEffect(() => {
    const container = scrollRef.current;
    const previousItems = prevDisplayItemsRef.current;
    prevDisplayItemsRef.current = displayItems;
    if (!container) return;

    const baseline = lastScrollHeightRef.current;
    const prepended =
      previousItems !== null &&
      previousItems.length > 0 &&
      displayItems.length > previousItems.length &&
      previousItems[0]?.key !== displayItems[0]?.key &&
      previousItems[previousItems.length - 1]?.key ===
        displayItems[displayItems.length - 1]?.key;
    if (prepended && baseline !== null) {
      prependAnchorRef.current = { height: baseline };
      startPrependAnchor(container);
    }
  }, [displayItems, scrollRef]);

  // 每次提交后记录总高度：向上翻页时以它为插入前的高度基准
  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (container) lastScrollHeightRef.current = container.scrollHeight;
  });

  // 切换会话/卸载时结束未完成的锚定，避免继续向旧容器补偿
  useEffect(() => () => stopPrependAnchorRef.current?.(), [activeId]);

  /**
   * 规则：流式更新高度后及时刷新虚拟列表尺寸。
   * ResizeObserver 回调要到绘制阶段才触发、React 重渲染又在其后，总高度会晚
   * 一帧；改为在流式 store 写入后的微任务里（此时新高度已渲染进 DOM、绘制之
   * 前）同步重测流式行，让 getTotalSize 与滚动判定用的 scrollHeight 同帧一致。
   */
  useEffect(() => {
    if (!activeStream) return;
    const measure = () => {
      const node = scrollRef.current?.querySelector<HTMLElement>(
        `[data-key="${activeStream.assistantId}"]`,
      );
      if (node) virtualizer.measureElement(node);
    };
    streamMeasureHook.current = measure;
    return () => {
      if (streamMeasureHook.current === measure) streamMeasureHook.current = null;
    };
  }, [activeStream, virtualizer, scrollRef]);

  return (
    <div className="messages-scroll" ref={scrollRef} onScroll={onScroll}>
      <div className="messages-container" aria-live="polite">
        {loading && activeId && <BubbleSkeleton />}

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
                  data-key={display.key}
                  ref={virtualizer.measureElement}
                  className="virtual-message-row"
                  style={{ transform: `translateY(${virtualRow.start}px)` }}
                >
                  <MessageListItem
                    display={display}
                    messageGroupMap={messageGroupMap}
                    selectMode={selectMode}
                    selectedMessageIds={selectedMessageIds}
                    streamingMessageId={activeStream?.assistantId ?? null}
                    failures={failures}
                    toolCalls={toolCalls}
                    canRegenerate={canRegenerateMessage}
                    onToggleSelect={onToggleSelect}
                    onRetry={onRetry}
                    onRegenerate={onRegenerate}
                    onShare={onShare}
                    onDelete={onDelete}
                    onPreviewAttachment={onPreviewAttachment}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}