import { useEffect, useRef } from 'react';
import { fetchLatestMessageStatus } from '@/api/client';
import { useConversationStatusStore } from '@/store/conversationStatus';
import type { ActiveStream } from './messages';

/** 后台生成完成轮询节奏：首次 3s，退避至 6s、10s 封顶（大多数生成在前 30s 内结束） */
const POLL_BASE_MS = 3_000;
const POLL_MAX_MS = 10_000;

interface UseGeneratingPollOptions {
  /** 服务端生成中的会话 id（持久化，刷新后恢复）：驱动侧边栏转圈与完成轮询 */
  generatingList: string[];
  /** 当前页面挂载的实时流：其完成由流回调收尾，无需轮询 */
  activeStream: ActiveStream | null;
  activeId: string | null;
}

/**
 * 后台生成完成检测（从 ChatPage 抽出，行为与原实现一致）：
 * 轮询生成中会话的最新消息状态——
 * - 生成中（streaming）→ 保持转圈；
 * - 完成（done）且此刻不在该会话 → 摘转圈、亮未读红点；
 * - 会话已删除 → 停止跟踪；网络瞬断 → 下轮再试（请求 silent，不弹错误提示）。
 * 成本控制：3s → 6s → 10s 退避；标签页隐藏时暂停、恢复可见立即补检；
 * ChatPage 卸载（跳看板）时暂停，重新进入时立即补检一次。
 */
export function useGeneratingPoll({ generatingList, activeStream, activeId }: UseGeneratingPollOptions) {
  /** 轮询异步完成瞬间的 activeId：判断“此刻是否正在查看该会话”要用最新值 */
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  useEffect(() => {
    if (generatingList.length === 0) return;
    let cancelled = false;
    let running = false;
    /** 下一次检测的等待时长（每轮排完后翻倍至封顶） */
    let delay = POLL_BASE_MS;
    let timer: number | null = null;

    async function checkGenerating() {
      if (running) return;
      running = true;
      try {
        const store = useConversationStatusStore.getState();
        for (const id of [...store.generatingIds]) {
          if (cancelled) return;
          // 本地仍挂载实时流的会话由流回调收尾，无需轮询
          if (activeStream && activeStream.conversationId === id) continue;
          const result = await fetchLatestMessageStatus(id);
          if (cancelled) return;
          if (!result.ok) {
            // 会话已删除/无权限：停止跟踪；临时失败保留状态、下轮再试
            if (result.notFound) store.clearGenerating(id);
            continue;
          }
          if (result.status === null) {
            // 会话已无消息可等：直接摘除转圈
            store.clearGenerating(id);
            continue;
          }
          if (result.status === 'streaming') continue;
          // 终态：摘除转圈；生成完成且此刻不在该会话 → 亮红点
          store.clearGenerating(id);
          if (id !== activeIdRef.current && result.status === 'done') {
            store.markUnread(id);
          }
        }
      } catch {
        // 单轮检测异常（网络抖动等）不打扰用户，下轮重试
      } finally {
        running = false;
      }
    }

    function clearTimer() {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    }

    /** 立即检测一轮，再按退避节奏排下一轮；隐藏时不排，恢复可见时由 visibilitychange 补检 */
    async function tick() {
      clearTimer();
      if (cancelled) return;
      await checkGenerating();
      if (cancelled || document.hidden) return;
      timer = window.setTimeout(() => void tick(), delay);
      delay = Math.min(delay * 2, POLL_MAX_MS);
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') void tick();
    }

    void tick();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [generatingList, activeStream, activeId]);
}
