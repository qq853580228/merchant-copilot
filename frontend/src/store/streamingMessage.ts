/**
 * 流式回答的轻量内容 store（不经过 React Query）。
 *
 * 流式期间每个 SSE 增量只写这里：订阅它的那一条消息行（MessageListItem）
 * 通过 useSyncExternalStore 重渲染，ChatPage、侧边栏、输入区等整页组件
 * 不再随每个 delta 整树重渲染——那是流式期间主线程被占满的最大来源。
 * 生成结束/停止/失败/断开时由 useChatStream 一次性回写查询缓存并删除条目。
 */

export interface StreamingMessageContent {
  content: string;
  reasoning: string;
}

const entries = new Map<string, StreamingMessageContent>();
const listeners = new Map<string, Set<() => void>>();

/**
 * 贴底滚动钩子，由 ChatPage 注册。
 * 写入 store 后用 queueMicrotask 触发：React 的同步渲染微任务在 notify 时
 * 已先入队，本回调后入队，因此顺序是「渲染 → 滚动 → 绘制」，仍在同一帧内，
 * 不会出现先绘制一帧「内容被顶起」再滚回的抖动。
 */
export const streamScrollHook: { current: (() => void) | null } = { current: null };

/**
 * 虚拟列表行高同步刷新钩子，由 ChatMessages 注册。
 * 同样在写入 store 后的微任务里、贴底滚动之前触发：此时流式行的新高度已
 * 渲染进 DOM，同步重测一遍即可让虚拟列表总高度在同一帧内跟上（ResizeObserver
 * 回调要等到绘制阶段才到，会晚一帧），滚动判定与列表尺寸保持一致。
 */
export const streamMeasureHook: { current: (() => void) | null } = { current: null };

function notify(messageId: string): void {
  const set = listeners.get(messageId);
  if (!set) return;
  for (const listener of set) listener();
}

/** 追加流式增量；带正文时排队一次「刷新行高 → 贴底滚动」 */
export function appendStreamingContent(
  messageId: string,
  patch: { content?: string; reasoning?: string },
): void {
  const previous = entries.get(messageId) ?? { content: '', reasoning: '' };
  entries.set(messageId, {
    content: patch.content ? previous.content + patch.content : previous.content,
    reasoning: patch.reasoning ? previous.reasoning + patch.reasoning : previous.reasoning,
  });
  notify(messageId);
  if (patch.content) {
    queueMicrotask(() => {
      streamMeasureHook.current?.();
      streamScrollHook.current?.();
    });
  }
}

/** 读取快照：引用只在写入时替换，满足 useSyncExternalStore 的稳定性要求 */
export function getStreamingContent(messageId: string): StreamingMessageContent | null {
  return entries.get(messageId) ?? null;
}

/** 删除条目并通知订阅者（订阅者随即回退到 React Query 中的正文） */
export function deleteStreamingContent(messageId: string): void {
  if (entries.delete(messageId)) notify(messageId);
}

export function subscribeStreamingContent(messageId: string, listener: () => void): () => void {
  let set = listeners.get(messageId);
  if (!set) {
    set = new Set();
    listeners.set(messageId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) listeners.delete(messageId);
  };
}
