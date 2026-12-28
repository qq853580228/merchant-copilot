import type { MessageInstance } from 'antd/es/message/interface';

type ToastType = 'success' | 'info' | 'warning' | 'error';

interface ToastItem {
  type: ToastType;
  content: string;
}

/** 相同提示在该时间窗口内只展示一次 */
const DEDUPE_WINDOW = 3_000;
/** 一次故障（并发请求或多个接口同时失败）内只保留第一条 error */
const ERROR_QUIET_WINDOW = 4_000;
/** 两条提示之间的间隔，避免视觉上连成一片 */
const QUEUE_GAP = 150;
/** 单条提示的展示时长（秒） */
const DEFAULT_DURATION = 2.5;
/** 等待提示容器挂载时的重试间隔 */
const RETRY_DELAY = 200;
/** 关闭动画结束后等待节点真正移除的最长时间 */
const CLOSE_GRACE = 400;
/** 提示仍未退场时的复查间隔（用户悬浮阅读时会一直保留提示） */
const NOTICE_POLL = 120;
/** 等待关闭回调的兜底时长：超过后改为轮询页面上的提示节点 */
const CLOSE_FALLBACK = DEFAULT_DURATION * 1000 + 600;

/** 页面上是否还有未退场的提示：antd 默认 prefixCls 为 ant */
function hasOpenNotice(): boolean {
  return document.querySelector('.ant-message-notice') !== null;
}

/**
 * 全局提示队列：所有 toast 串行展示，确保同一时间只有一条提示。
 * 相同类型 + 文案在 DEDUPE_WINDOW 内只提示一次，避免并发失败刷屏。
 */
const queue: ToastItem[] = [];
const recent = new Map<string, number>();

let api: MessageInstance | null = null;
let showing = false;
let drainScheduled = false;
/** 上一条 error 的入队时间，用于故障合并 */
let lastErrorAt = 0;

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
    let timer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };
    /** 同一时刻只保留一条等待链，避免多个定时器互相覆盖 */
    const schedule = (fn: () => void, ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fn, ms);
    };
    /** 等提示节点真正离场后再结束本条，避免与下一条同时出现在页面上 */
    const finishAfterLeave = (deadline: number) => {
      if (settled) return;
      if (!hasOpenNotice() || Date.now() >= deadline) {
        finish();
        return;
      }
      schedule(() => finishAfterLeave(deadline), NOTICE_POLL);
    };

    api.open({
      type: item.type,
      content: item.content,
      duration: DEFAULT_DURATION,
      // onClose 在关闭动画开始时回调，此时节点还留在页面上
      onClose: () => finishAfterLeave(Date.now() + CLOSE_GRACE),
    });

    // 兜底：悬浮在提示上时 antd 会暂停关闭计时（用户可能正在读长文案），
    // 只要提示还在页面上就继续等，绝不抢先放行下一条；
    // 仅当提示已消失而 onClose 未回调（如容器被卸载）才结束本条，避免队列卡死。
    const watch = () => {
      if (settled) return;
      if (hasOpenNotice()) {
        schedule(watch, NOTICE_POLL);
        return;
      }
      finish();
    };
    schedule(watch, CLOSE_FALLBACK);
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
  // 一次故障会让多个接口同时失败，error 只提示第一条，其余在窗口内静默丢弃
  if (type === 'error') {
    const now = Date.now();
    if (now - lastErrorAt < ERROR_QUIET_WINDOW) return;
    lastErrorAt = now;
  }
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
