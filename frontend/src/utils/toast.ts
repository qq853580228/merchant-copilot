import type { MessageInstance } from 'antd/es/message/interface';

type ToastType = 'success' | 'info' | 'warning' | 'error';

interface ToastItem {
  type: ToastType;
  content: string;
}

/** 相同提示在该时间窗口内只展示一次 */
const DEDUPE_WINDOW = 3_000;
/** 两条提示之间的间隔，避免视觉上连成一片 */
const QUEUE_GAP = 150;
/** 单条提示的展示时长（秒） */
const DEFAULT_DURATION = 2.5;
/** 等待提示容器挂载时的重试间隔 */
const RETRY_DELAY = 200;

/**
 * 全局提示队列：所有 toast 串行展示，确保同一时间只有一条提示。
 * 相同类型 + 文案在 DEDUPE_WINDOW 内只提示一次，避免并发失败刷屏。
 */
const queue: ToastItem[] = [];
const recent = new Map<string, number>();

let api: MessageInstance | null = null;
let showing = false;
let drainScheduled = false;

function keyOf(item: ToastItem): string {
  return `${item.type}:${item.content}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function isDuplicate(item: ToastItem): boolean {
  const key = keyOf(item);
  if (queue.some((queued) => keyOf(queued) === key)) return true;
  const last = recent.get(key);
  return last !== undefined && Date.now() - last < DEDUPE_WINDOW;
}

function remember(item: ToastItem): void {
  const now = Date.now();
  recent.set(keyOf(item), now);
  // 清理过期记录，避免 Map 无限增长
  for (const [key, time] of recent) {
    if (now - time >= DEDUPE_WINDOW) recent.delete(key);
  }
}

function showOne(item: ToastItem): Promise<void> {
  return new Promise((resolve) => {
    if (!api) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    // 兜底：即使 onClose 未触发，也不会卡住队列
    const timer = window.setTimeout(finish, DEFAULT_DURATION * 1000 + 600);
    api.open({
      type: item.type,
      content: item.content,
      duration: DEFAULT_DURATION,
      onClose: () => {
        window.clearTimeout(timer);
        finish();
      },
    });
  });
}

async function drain(): Promise<void> {
  if (showing) return;
  showing = true;
  try {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;
      if (!api) {
        // 容器尚未挂载：放回队列，等注册后再展示
        queue.unshift(item);
        return;
      }
      await showOne(item);
      if (queue.length > 0) await delay(QUEUE_GAP);
    }
  } finally {
    showing = false;
    if (queue.length > 0) {
      if (api) scheduleDrain();
      else window.setTimeout(scheduleDrain, RETRY_DELAY);
    }
  }
}

function scheduleDrain(): void {
  if (drainScheduled) return;
  drainScheduled = true;
  // 放到微任务中，让同一轮事件循环内的并发报错先全部入队，再统一去重
  queueMicrotask(() => {
    drainScheduled = false;
    void drain();
  });
}

function enqueue(type: ToastType, content: string): void {
  if (!content) return;
  const item: ToastItem = { type, content };
  if (isDuplicate(item)) return;
  remember(item);
  queue.push(item);
  scheduleDrain();
}

/** 由根组件注册 AntApp 的 message 实例，保证全局只有一个提示容器 */
export function registerToastApi(instance: MessageInstance): void {
  api = instance;
  scheduleDrain();
}

export const toast = {
  success: (content: string) => enqueue('success', content),
  info: (content: string) => enqueue('info', content),
  warning: (content: string) => enqueue('warning', content),
  error: (content: string) => enqueue('error', content),
};
