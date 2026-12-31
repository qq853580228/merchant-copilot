import { useEffect, useRef, useState } from 'react';

/** 停止中的会话标记（sessionStorage）：刷新会丢内存状态，但短时间内必须继续拦截新生成 */
const STOPPING_IDS_STORAGE_KEY = 'chat:stopping-conversation-ids';
/** 标记有效期：覆盖「停止接口在途 + 刷新重进」的最坏窗口 */
const STOPPING_TTL_MS = 10_000;
/** 页面内「停止中」上限：停止接口迟迟不返回时强制恢复，避免锁死输入 */
const STOPPING_SETTLE_MS = 6000;

/** 读取并清理过期的停止中标记 */
function readStoppingIds(): Record<string, number> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(STOPPING_IDS_STORAGE_KEY) ?? '{}') as Record<
      string,
      number
    >;
    const now = Date.now();
    return Object.entries(raw).reduce<Record<string, number>>((acc, [id, at]) => {
      if (typeof at === 'number' && now - at < STOPPING_TTL_MS) acc[id] = at;
      return acc;
    }, {});
  } catch {
    return {};
  }
}

/** 增删停止中标记；写不进去（隐私模式/配额）时降级为仅内存标记 */
function patchStoppingIds(patch: (ids: Record<string, number>) => void): void {
  const ids = readStoppingIds();
  patch(ids);
  try {
    sessionStorage.setItem(STOPPING_IDS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // 忽略：内存标记仍能覆盖当前页面生命周期内的发送/重新生成判断
  }
}

/**
 * 「停止中」门禁：停止接口落定前禁止发送与重新生成。
 * 服务端按消息 id 记账，停止未落定时发起新一轮生成，可能被当成「要停的那一轮」取消；
 * 因此门禁必须按会话记录，并提供超时兜底与跨刷新恢复。
 */
export function useStoppingGate() {
  const [stoppingIds, setStoppingIds] = useState<Record<string, number>>(() => readStoppingIds());
  const timersRef = useRef(new Map<string, number>());

  function clearTimer(conversationId: string) {
    const timer = timersRef.current.get(conversationId);
    if (timer === undefined) return;
    window.clearTimeout(timer);
    timersRef.current.delete(conversationId);
  }

  /** 停止落定（成功/超时）：解除该会话的门禁 */
  function endStopping(conversationId: string) {
    clearTimer(conversationId);
    setStoppingIds((current) => {
      if (!(conversationId in current)) return current;
      const next = { ...current };
      delete next[conversationId];
      return next;
    });
    patchStoppingIds((ids) => {
      delete ids[conversationId];
    });
  }

  function scheduleRelease(conversationId: string, delayMs: number) {
    clearTimer(conversationId);
    timersRef.current.set(
      conversationId,
      window.setTimeout(() => endStopping(conversationId), Math.max(0, delayMs)),
    );
  }

  /** 停止请求已发出：落定前一直拦截该会话的新生成，超时兜底强制解除 */
  function beginStopping(conversationId: string) {
    const now = Date.now();
    setStoppingIds((current) => ({ ...current, [conversationId]: now }));
    patchStoppingIds((ids) => {
      ids[conversationId] = now;
    });
    scheduleRelease(conversationId, STOPPING_SETTLE_MS);
  }

  function isStopping(conversationId: string | null | undefined): boolean {
    return Boolean(conversationId && stoppingIds[conversationId]);
  }

  useEffect(() => {
    const timers = timersRef.current;
    // 刷新重进：按剩余有效期继续拦截，到期自动解除，避免门禁永久残留
    const now = Date.now();
    Object.entries(readStoppingIds()).forEach(([id, at]) => {
      scheduleRelease(id, STOPPING_TTL_MS - (now - at));
    });
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { beginStopping, endStopping, isStopping };
}
