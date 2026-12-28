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
  /** 输出类型阶段：thinking 思考中；waiting-body 等工具；answering 思考已结束（reasoning_end）正文未到 */
  phase: 'thinking' | 'waiting-body' | 'answering';
  /** reasoning 增量在途：reasoning_end 或正文增量到达即 false（区分第一轮正文输出与第二轮思考追加） */
  reasoningActive: boolean;
  /** 首个 reasoning 增量与末个 reasoning_end 的本地时间戳（ms）：done 未到（停止/失败）时估算思考耗时 */
  reasoningStartedAt: number | null;
  reasoningEndedAt: number | null;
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

/** tool_call 事件到达：正文未到则切 waiting-body（思考等待工具），并刷新行高与滚动 */
export function markStreamingWaiting(messageId: string): void {
  const entry = entries.get(messageId);
  // 空白增量（"\n\n" 等）不算正文已到：否则第一轮工具调用后阶段卡死在 answering，加载态消失
  if (!entry || entry.content.trim() || entry.phase === 'waiting-body') return;
  entries.set(messageId, { ...entry, phase: 'waiting-body' });
  notify(messageId);
  queueMicrotask(() => {
    streamMeasureHook.current?.();
    streamScrollHook.current?.();
  });
}

/** reasoning_end 事件到达：思考完全结束，切 answering（正文加载态），并刷新行高与滚动 */
export function markReasoningEnded(messageId: string): void {
  const entry = entries.get(messageId);
  if (!entry) return;
  if (entry.phase === 'answering' && !entry.reasoningActive) return;
  entries.set(messageId, {
    ...entry,
    phase: 'answering',
    reasoningActive: false,
    reasoningEndedAt: Date.now(),
  });
  notify(messageId);
  queueMicrotask(() => {
    streamMeasureHook.current?.();
    streamScrollHook.current?.();
  });
}

/** 追加流式增量；排队一次「刷新行高 → 贴底滚动」（思考过程长高同样要跟底） */
export function appendStreamingContent(
  messageId: string,
  patch: { content?: string; reasoning?: string },
): void {
  const previous = entries.get(messageId) ?? {
    content: '',
    reasoning: '',
    phase: 'thinking' as const,
    reasoningActive: false,
    reasoningStartedAt: null,
    reasoningEndedAt: null,
  };
  entries.set(messageId, {
    content: patch.content ? previous.content + patch.content : previous.content,
    reasoning: patch.reasoning ? previous.reasoning + patch.reasoning : previous.reasoning,
    // 空白正文不算「已进入正文输出」：工具轮后的第二轮思考要能回切 thinking，面板随之重新展开
    phase: patch.reasoning && !previous.content.trim() ? 'thinking' : previous.phase,
    reasoningActive: patch.content ? false : patch.reasoning ? true : previous.reasoningActive,
    reasoningStartedAt:
      patch.reasoning && previous.reasoningStartedAt === null
        ? Date.now()
        : previous.reasoningStartedAt,
    reasoningEndedAt: previous.reasoningEndedAt,
  });
  notify(messageId);
  queueMicrotask(() => {
    streamMeasureHook.current?.();
    streamScrollHook.current?.();
  });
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
