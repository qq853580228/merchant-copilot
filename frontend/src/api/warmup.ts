import { API_BASE_URL, API_PATH, WARMUP } from '@/constants/api';

/** warming=未确认（可能冷启动中），ready=已确认可用，unavailable=多轮探测仍失败 */
export type BackendWarmupState = 'warming' | 'ready' | 'unavailable';

type WarmupListener = (state: BackendWarmupState) => void;

let state: BackendWarmupState = 'warming';
let probing = false;
const listeners = new Set<WarmupListener>();

function setState(next: BackendWarmupState): void {
  if (state === next) return;
  state = next;
  listeners.forEach((listener) => listener(next));
}

/** 后端是否已确认可用：未确认前请求层延长超时，避免唤醒中的请求先失败 */
export function isBackendReady(): boolean {
  return state === 'ready';
}

export function subscribeBackendWarmup(listener: WarmupListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 任意请求收到响应即可确认后端已唤醒，不必等健康检查结果 */
export function markBackendReady(): void {
  setState('ready');
}

/** 等待冷启动结束（就绪或确认不可用）：首屏请求先等唤醒，避免唤醒中途直接失败 */
export function waitUntilBackendReady(): Promise<void> {
  if (state !== 'warming') return Promise.resolve();
  // 兜底确保探测已启动，避免没有任何组件挂载时一直等待
  void probeBackendUntilReady();
  return new Promise((resolve) => {
    const unsubscribe = subscribeBackendWarmup((next) => {
      if (next === 'warming') return;
      unsubscribe();
      resolve();
    });
  });
}

/**
 * 探测健康检查以唤醒 Render 免费实例：单次探测允许等待一个完整冷启动周期，
 * 失败后按固定间隔重试（健康检查为只读轻量请求，可安全重复），超过上限标记不可用。
 */
export async function probeBackendUntilReady(): Promise<void> {
  if (probing || state === 'ready') return;
  probing = true;
  try {
    for (let attempt = 1; attempt <= WARMUP.MAX_ATTEMPTS; attempt += 1) {
      if (isBackendReady()) return;
      if (await probeOnce()) {
        markBackendReady();
        return;
      }
      if (attempt < WARMUP.MAX_ATTEMPTS) await delay(WARMUP.RETRY_DELAY);
    }
    setState('unavailable');
  } finally {
    probing = false;
  }
}

async function probeOnce(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WARMUP.PROBE_TIMEOUT);
  try {
    const response = await fetch(`${API_BASE_URL}${API_PATH.health}`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
