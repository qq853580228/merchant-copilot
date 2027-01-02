import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { requestStopMessage } from '@/api/client';
import {
  resumeConversationStream,
  streamConversationMessage,
  StreamRequestError,
} from '@/api/stream';
import { createClientMessageId, isClientMessageId } from '@/utils/chat';
import { toast } from '@/utils/toast';
import { useStoppingGate } from './useStoppingGate';
import { useConversationStatusStore } from '@/store/conversationStatus';
import {
  appendStreamingContent,
  deleteStreamingContent,
  getStreamingContent,
  markStreamingWaiting,
  markReasoningEnded,
} from '@/store/streamingMessage';
import type { Message, MessagePage, StreamDone, StreamMeta } from '@/types';
import {
  conversationsKey,
  isAbortError,
  messagesKey,
  type ActiveStream,
  type FailureInfo,
  type StartStreamOptions,
} from './messages';

interface UseChatStreamOptions {
  activeId: string | null;
  /** 流式输出成功：发送时输入框已清空，页面只需丢弃待回显的暂存内容 */
  onRequestSucceeded: (content: string, regenerate: boolean) => void;
  /** 流式输出失败：由页面回显发送时清空的正文与附件，方便用户修改后重试 */
  onRequestFailed: (content: string, regenerate: boolean) => void;
}

/**
 * 流式增量的合并刷新间隔（rAF 驱动，约 30fps 上限）：chunk 先缓冲、按此间隔
 * 批量回写，突发到达的多个 chunk 合并为一次渲染，渲染频率封顶；调大会让一批字
 * 同时挂载、同时渐显，打字机级联感被掩盖。用 rAF 而非 setTimeout：与绘制同帧对齐。
 */
const STREAM_FLUSH_INTERVAL_MS = 32;

/** 等待首条 meta（服务端消息 id）的超时：超时仍未到达则直接断开，不再调停止接口 */
const PENDING_STOP_TIMEOUT_MS = 5000;

/** 用户主动停止的消息 id（sessionStorage）：刷新会丢光内存状态，但停止意图必须跨刷新保留 */
const STOPPED_IDS_STORAGE_KEY = 'chat:stopped-message-ids';
/** 停止标记有效期：只需覆盖「停止后回查状态仍延迟」的窗口 */
const STOPPED_IDS_TTL_MS = 60_000;

/** 读取并清理过期的停止标记 */
function readStoppedIds(): Record<string, number> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(STOPPED_IDS_STORAGE_KEY) ?? '{}') as Record<
      string,
      number
    >;
    const now = Date.now();
    return Object.entries(raw).reduce<Record<string, number>>((acc, [id, at]) => {
      if (typeof at === 'number' && now - at < STOPPED_IDS_TTL_MS) acc[id] = at;
      return acc;
    }, {});
  } catch {
    return {};
  }
}

/** 增删停止标记；写不进去（隐私模式/配额）时降级为仅内存标记 */
function patchStoppedIds(patch: (ids: Record<string, number>) => void): void {
  const ids = readStoppedIds();
  patch(ids);
  try {
    sessionStorage.setItem(STOPPED_IDS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // 忽略：内存标记仍能覆盖当前页面生命周期内的续接判断
  }
}

interface PendingStreamDelta {
  conversationId: string;
  messageId: string;
  content: string;
  reasoning: string;
}

/** completeStream 的可调项：默认写会话列表终态并摘转圈 */
interface CompleteStreamOptions {
  /** 终态后失效的查询；null 表示不主动失效（由调用方按需 refetch 兜底） */
  queryKey?: QueryKey | null;
  /** 是否摘除转圈标记（被动中断/失败回源路径不摘） */
  clearGenerating?: boolean;
}

export function useChatStream({
  activeId,
  onRequestSucceeded,
  onRequestFailed,
}: UseChatStreamOptions) {
  const queryClient = useQueryClient();
  const [activeStream, setActiveStream] = useState<ActiveStream | null>(null);
  /** 停止接口已发出但未落定的会话：该会话的输入框与重新生成保持禁用 */
  const { beginStopping, endStopping, isStopping } = useStoppingGate();
  const stopping = isStopping(activeId);
  const [failures, setFailures] = useState<Record<string, FailureInfo>>({});
  /** 已收集的 tool_call 事件（按助手消息分组）：仅本地静默收集，不渲染进气泡（§1.4） */
  const [toolCalls, setToolCalls] = useState<
    Record<string, { name: string; status: 'start' | 'done'; error: string | null }[]>
  >({});
  const activeStreamRef = useRef<ActiveStream | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  /** 「待停止」超时定时器：停止时首条 meta 尚未到达，仅在等待服务端 id 期间存在 */
  const pendingStopTimerRef = useRef<number | null>(null);
  /** 尚未回写的流式正文/思考增量，按 STREAM_FLUSH_INTERVAL_MS 批量合并 */
  const pendingDeltaRef = useRef<PendingStreamDelta | null>(null);
  /** 服务端 meta 下发的助手消息 id（本地占位 id → 服务端 id），终态时据此纠正消息 id */
  const serverMessageIdsRef = useRef<Record<string, string>>({});
  /** 用户主动停止过的消息 id：停止后回查可能短暂仍读到 streaming，不能被自动续接逻辑捡回来 */
  const stoppedMessageIdsRef = useRef<Set<string>>(new Set());
  const flushFrameRef = useRef<number | null>(null);
  const lastFlushAtRef = useRef(0);

  useEffect(() => {
    return () => {
      // 卸载（跳转看板等页面）时软断开：服务端继续后台生成，回到会话可续接
      const stream = activeStreamRef.current;
      if (stream) detachStream(stream);
      // 兜底：孤立缓冲（正常都随流终止落库）也要落库，避免卸载瞬间丢字
      finalizeResidualStream();
      clearPendingStopTimer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateMessage(
    conversationId: string,
    messageId: string,
    updater: (message: Message) => Message,
  ) {
    // 终态后占位 id 已纠正为服务端 id：两个 id 都匹配，避免纠正前后写到不同条目
    const targetId = serverMessageIdsRef.current[messageId] ?? messageId;
    queryClient.setQueryData<MessagePage>(messagesKey(conversationId), (current) =>
      current
        ? {
            ...current,
            items: current.items.map((i) =>
              i.id === messageId || i.id === targetId ? updater(i) : i,
            ),
          }
        : current,
    );
  }

  /**
   * 立即把缓冲的增量写入流式内容 store（取消待执行的刷新帧）。流式期间正文不进
   * React Query：写 store 只有订阅中的那条消息行重渲染，避免每个 delta 把 ChatPage
   * 整页重渲染一遍（流式卡顿的最大来源）。
   */
  function flushPendingDeltas() {
    if (flushFrameRef.current !== null) window.cancelAnimationFrame(flushFrameRef.current);
    flushFrameRef.current = null;
    const pending = pendingDeltaRef.current;
    if (!pending) return;
    pendingDeltaRef.current = null;
    lastFlushAtRef.current = performance.now();
    if (!pending.content && !pending.reasoning) return;
    appendStreamingContent(pending.messageId, {
      content: pending.content,
      reasoning: pending.reasoning,
    });
  }

  /**
   * 终止路径专用：冲刷缓冲 → 把 store 里累积的完整正文一次性回写查询缓存 → 删除条目。
   * 各终止路径（完成/停止/失败/断开/卸载）必须先调它再写终态，避免丢字或正文留空。
   */
  function finalizeStreamContent(conversationId: string, messageId: string) {
    flushPendingDeltas();
    const entry = getStreamingContent(messageId);
    if (entry && (entry.content || entry.reasoning)) {
      updateMessage(conversationId, messageId, (item) => ({
        ...item,
        content: entry.content || item.content,
        reasoning: entry.reasoning || item.reasoning,
        // 思考已结束但 done 未到（停止/失败）：补本地估算的思考耗时，服务端值随后到达会覆盖
        ...(entry.reasoningEndedAt !== null &&
        entry.reasoningStartedAt !== null &&
        (item.reasoningMs === null || item.reasoningMs === undefined)
          ? { reasoningMs: entry.reasoningEndedAt - entry.reasoningStartedAt }
          : {}),
        // 只把 pending 提升为 streaming，绝不把终态改回生成中
        ...(item.status === 'pending' ? { status: 'streaming' } : {}),
      }));
    }
    deleteStreamingContent(messageId);
  }

  /** 兜底：上一条流若残留未终止的缓冲，按其目标消息落库 */
  function finalizeResidualStream() {
    const residual = pendingDeltaRef.current;
    if (residual) finalizeStreamContent(residual.conversationId, residual.messageId);
  }

  /** 缓冲流式增量并按间隔节流回写：同批到达的 chunk 合并成一次渲染，避免全量重渲染 */
  function enqueueStreamDelta(
    conversationId: string,
    messageId: string,
    delta: { content?: string; reasoning?: string },
  ) {
    const pending = pendingDeltaRef.current;
    if (pending && pending.conversationId === conversationId && pending.messageId === messageId) {
      pending.content += delta.content ?? '';
      pending.reasoning += delta.reasoning ?? '';
    } else {
      // 正常流程终止时已冲刷，走到这里只可能是异常残留，直接以新流为准
      pendingDeltaRef.current = {
        conversationId,
        messageId,
        content: delta.content ?? '',
        reasoning: delta.reasoning ?? '',
      };
    }
    if (flushFrameRef.current !== null) return;
    const tick = () => {
      flushFrameRef.current = null;
      if (performance.now() - lastFlushAtRef.current >= STREAM_FLUSH_INTERVAL_MS) {
        flushPendingDeltas();
      } else {
        // 间隔未到：下一帧再判（rAF 在隐藏标签页自动暂停，后台不空转）
        flushFrameRef.current = window.requestAnimationFrame(tick);
      }
    };
    flushFrameRef.current = window.requestAnimationFrame(tick);
  }

  /** 活动流仍属于该消息时返回 true；否则流已被停止/切换/新流接管 */
  const isActive = (assistantId: string) => activeStreamRef.current?.assistantId === assistantId;

  /** 回调守卫：活动流被接管后，旧流的迟到事件一律忽略 */
  function guardFor<A extends unknown[]>(assistantId: string, fn: (...args: A) => void) {
    return (...args: A) => {
      if (!isActive(assistantId)) return;
      fn(...args);
    };
  }

  /** 首发/续接共用的 chunk 回调：逐块进节流缓冲（含首个 chunk 的性能打点） */
  function chunkHandlers(conversationId: string, assistantId: string) {
    return {
      onReasoning: guardFor(assistantId, (reasoning: string) => {
        enqueueStreamDelta(conversationId, assistantId, { reasoning });
      }),
      // 思考结束：先冲刷缓冲的 reasoning 再标记，避免末段推理晚于 end 落进 store
      onReasoningEnd: guardFor(assistantId, () => {
        flushPendingDeltas();
        markReasoningEnded(assistantId);
      }),
      onDelta: guardFor(assistantId, (delta: string) => {
        if (delta.length > 0) performance.mark('sse-first-chunk');
        enqueueStreamDelta(conversationId, assistantId, { content: delta });
      }),
      // tool_call：解析失败 catch 后静默跳过，只收集不渲染，不影响文本流（§1.4）
      onToolCall: guardFor(assistantId, (raw: string) => {
        try {
          const parsed = JSON.parse(raw) as { name?: unknown; status?: unknown; error?: unknown };
          if (
            typeof parsed.name !== 'string' ||
            (parsed.status !== 'start' && parsed.status !== 'done')
          ) {
            return;
          }
          const entry = {
            name: parsed.name,
            status: parsed.status as 'start' | 'done',
            error: typeof parsed.error === 'string' ? parsed.error : null,
          };
          setToolCalls((prev) => ({ ...prev, [assistantId]: [...(prev[assistantId] ?? []), entry] }));
          // 按事件类型切阶段：先冲刷缓冲的 reasoning 再切 waiting-body，避免被后到的推理顶回
          flushPendingDeltas();
          markStreamingWaiting(assistantId);
        } catch {
          // 畸形 JSON：静默忽略，文本流照常
        }
      }),
    };
  }

  function resetActiveStream() {
    activeStreamRef.current = null;
    abortControllerRef.current = null;
    setActiveStream(null);
  }

  function clearActiveStream(stream: ActiveStream) {
    if (!isActive(stream.assistantId)) return;
    resetActiveStream();
  }

  function clearFailure(assistantId: string) {
    setFailures((current) => {
      const next = { ...current };
      delete next[assistantId];
      return next;
    });
  }

  /** 读取缓存里的消息：停止后回查会整页覆盖缓存，先把本地已停止的结果留一份 */
  function readCachedMessage(conversationId: string, messageId: string): Message | null {
    const page = queryClient.getQueryData<MessagePage>(messagesKey(conversationId));
    return page?.items.find((item) => item.id === messageId) ?? null;
  }

  /**
   * 停止后回查：只为拉回服务端落库的思考耗时/耗时口径。
   * 停止请求可能早于服务端开始本次生成（重新生成尤其明显：消息行还在上一轮已落库的状态），
   * 此时回查读到的仍是上一轮的旧正文，直接覆盖缓存会把原回答重新显示出来。
   * 因此只有服务端已写入终态才采信整行，否则正文/状态保留本地已停止的结果。
   */
  async function refreshStoppedMessage(conversationId: string, messageId: string): Promise<string | null> {
    const local = readCachedMessage(conversationId, messageId);
    await queryClient.invalidateQueries({ queryKey: messagesKey(conversationId) });
    const serverModel =
      queryClient
        .getQueryData<MessagePage>(messagesKey(conversationId))
        ?.items.find((item) => item.id === messageId)?.model ?? null;
    if (!local) return serverModel;
    queryClient.setQueryData<MessagePage>(messagesKey(conversationId), (current) => {
      if (!current) return current;
      const index = current.items.findIndex((item) => item.id === messageId);
      const server = index === -1 ? null : current.items[index];
      // 服务端已落库本次停止/失败终态：整行以服务端为准，与刷新后口径一致
      if (!server || server.status === 'stopped' || server.status === 'error') return current;
      const items = [...current.items];
      items[index] = {
        ...server,
        status: local.status,
        content: local.content,
        // model 本地优先：meta 下发的新 model 不被未落库旧行的旧 model 覆盖
        model: local.model ?? server.model,
        reasoning: local.reasoning,
        durationMs: local.durationMs,
        ttftMs: local.ttftMs,
        reasoningMs: server.reasoningMs ?? local.reasoningMs,
      };
      return { ...current, items };
    });
    return serverModel;
  }

  /** 用户消息先以临时 id 入列，拿到服务端 id 后替换，避免删除/分享时引用不存在的 id */
  function replaceTempUserMessageId(conversationId: string, assistantId: string, userId: string) {
    queryClient.setQueryData<MessagePage>(messagesKey(conversationId), (current) => {
      if (!current) return current;
      const index = current.items.findIndex((item) => item.id === assistantId);
      if (index <= 0) return current;
      const previous = current.items[index - 1];
      if (!previous || previous.role !== 'user' || previous.id === userId) return current;
      const items = [...current.items];
      items[index - 1] = { ...previous, id: userId };
      return { ...current, items };
    });
  }

  /**
   * 终态写回前把助手占位消息的本地 id 纠正为服务端 id：
   * 失败/停止不会走 done，id 若停留在 local-xxx，重试/重新生成把它回传后端就找不到目标消息。
   * 未收到 meta（无服务端 id）时保持原 id。
   */
  function adoptServerMessageId(conversationId: string, assistantId: string): string {
    const serverId = serverMessageIdsRef.current[assistantId];
    if (!serverId || serverId === assistantId) return assistantId;
    updateMessage(conversationId, assistantId, (item) => ({ ...item, id: serverId }));
    // 工具轨迹按消息 id 存放，键同步迁移，否则纠正 id 后轨迹查不到即消失
    setToolCalls((prev) => {
      if (!(assistantId in prev)) return prev;
      const { [assistantId]: entries, ...rest } = prev;
      return { ...rest, [serverId]: entries };
    });
    return serverId;
  }

  /**
   * 登记新活动流并返回其 AbortController：占位 ref、标记生成中（持久化，
   * 切走/刷新后侧边栏仍展示转圈，直到轮询或流回调确认终态）。
   */
  function openStream(stream: ActiveStream): AbortController {
    const controller = new AbortController();
    activeStreamRef.current = stream;
    abortControllerRef.current = controller;
    setActiveStream(stream);
    useConversationStatusStore.getState().markGenerating(stream.conversationId);
    return controller;
  }

  /** 开新流/续流共同开场：已有活动流则放弃；落库残留缓冲并重置节流时钟 */
  function prepareStream(): boolean {
    if (activeStreamRef.current) return false;
    finalizeResidualStream();
    lastFlushAtRef.current = 0;
    return true;
  }

  /**
   * 终结序列（成功与回源路径共用）：冲刷并回写正文 → 写终态（result 为 null
   * 表示只回源不失效状态）→ 清活动流 → 摘转圈 → 失效查询。
   */
  function completeStream(
    stream: ActiveStream,
    result: StreamDone | null,
    { queryKey = conversationsKey, clearGenerating = true }: CompleteStreamOptions = {},
  ) {
    const { conversationId, assistantId } = stream;
    finalizeStreamContent(conversationId, assistantId);
    if (result) {
      // 消息 id 换成服务端 id 时，本地 toolCalls 的键同步迁移，否则轨迹查不到即消失
      const finalId = result.messageId || serverMessageIdsRef.current[assistantId] || assistantId;
      if (finalId !== assistantId) {
        setToolCalls((prev) => {
          if (!(assistantId in prev)) return prev;
          const { [assistantId]: entries, ...rest } = prev;
          return { ...rest, [finalId]: entries };
        });
      }
      updateMessage(conversationId, assistantId, (item) => ({
        ...item,
        id: finalId,
        status: result.status || 'done',
        durationMs: result.durationMs,
        ttftMs: result.ttftMs,
        reasoningMs: result.reasoningMs,
      }));
    }
    clearActiveStream(stream);
    if (clearGenerating) useConversationStatusStore.getState().clearGenerating(conversationId);
    if (queryKey) void queryClient.invalidateQueries({ queryKey });
  }

  function stopStreaming() {
    const stream = activeStreamRef.current;
    if (!stream) return;

    // 先把 store 正文回写查询缓存，保证停止前收到的字不丢；「已停止」等停止接口落定后再写
    finalizeStreamContent(stream.conversationId, stream.assistantId);
    stream.stoppedByUser = true;
    const messageId = adoptServerMessageId(stream.conversationId, stream.assistantId);
    updateMessage(stream.conversationId, messageId, (item) => ({
      ...item,
      durationMs: Date.now() - stream.startedAt,
    }));

    const controller = abortControllerRef.current;
    resetActiveStream();
    // 用户主动停止：生成结束且用户正在查看，摘除转圈、不亮红点
    useConversationStatusStore.getState().clearGenerating(stream.conversationId);

    if (!stream.serverMessageId) {
      // 首条 meta 还没到（prepareChat 尚未返回）：此时立刻断开会被服务端当作被动断开继续生成。
      // 保留连接等 meta 到达，拿到服务端 id 后立即调停止接口再断开；超时兜底直接断开。
      stream.pendingStop = true;
      // 没有可回查的服务端 id：立即定格为已停止
      updateMessage(stream.conversationId, messageId, (item) => ({ ...item, status: 'stopped' }));
      beginStopping(stream.conversationId);
      pendingStopTimerRef.current = window.setTimeout(() => {
        pendingStopTimerRef.current = null;
        controller?.abort();
        endStopping(stream.conversationId);
      }, PENDING_STOP_TIMEOUT_MS);
      return;
    }

    // 先让服务端记录「用户主动停止」，再中断 SSE；请求失败也要中断连接
    const serverMessageId = stream.serverMessageId;
    rememberStopped(serverMessageId);
    // 停止接口落定前保持「停止中」，期间不允许再发起新生成
    beginStopping(stream.conversationId);
    void stopOnServer(
      stream.conversationId,
      serverMessageId,
      stream.generationId,
      () => controller?.abort(),
    ).finally(() => controller?.abort());
  }

  /** 待停止等待结束（meta 到达或超时）：清掉兜底定时器 */
  function clearPendingStopTimer() {
    if (pendingStopTimerRef.current === null) return;
    window.clearTimeout(pendingStopTimerRef.current);
    pendingStopTimerRef.current = null;
  }

  /** 本轮 stream fetch 的 settle 通知：停止后的回查须等它落定，避免读到 regenerate 前旧行 */
  const fetchSettledRef = useRef<Promise<void> | null>(null);
  /** 本轮 meta 下发的 model（null=尚未收到）：回查后据此判断本轮 regenerate 是否已落库 */
  const metaModelRef = useRef<string | null>(null);

  /** 停止后回查：本轮 regenerate 未落库时延迟 500ms 重试，最多 2 次，之后按现状展示 */
  async function refreshStoppedMessageWithRetry(conversationId: string, messageId: string) {
    const metaModel = metaModelRef.current;
    const localBefore = readCachedMessage(conversationId, messageId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 500));
      }
      const serverModel = await refreshStoppedMessage(conversationId, messageId);
      if (metaModel) {
        // meta 已到：服务端原始 model 与本轮一致才算 regenerate 已落库（合并后 row.model 恒为本地值）
        if (serverModel === metaModel) return;
        continue;
      }
      const row = readCachedMessage(conversationId, messageId);
      // meta 未到：比 regeneratedAt/model 与回查前本地行，明显早于本轮占位即未生效
      const rowAt = row?.regeneratedAt ? Date.parse(row.regeneratedAt) : Number.NaN;
      const localAt = localBefore?.regeneratedAt
        ? Date.parse(localBefore.regeneratedAt)
        : Number.NaN;
      let applied = true;
      if (!Number.isNaN(localAt)) {
        applied = Number.isNaN(rowAt) ? row?.model === localBefore?.model : rowAt >= localAt - 5000;
      }
      if (applied) return;
    }
  }

  /**
   * 调停止接口并回查终态：失败重试一次，两次都失败说明服务端可能还在生成，
   * 此时不解除「停止中」，交由门禁超时兜底，避免立刻发起的新一轮被误杀。
   */
  async function stopOnServer(
    conversationId: string,
    messageId: string,
    generationId?: string,
    abortStream?: () => void,
  ) {
    if (!(await requestStopWithRetry(conversationId, messageId, generationId))) {
      toast.warning('停止生成失败，请稍后重试');
      return;
    }
    // 204 后定格：正文回写 + 标记已停止
    finalizeStreamContent(conversationId, messageId);
    updateMessage(conversationId, messageId, (item) => ({ ...item, status: 'stopped' }));
    endStopping(conversationId);
    // 先中断本让 stream fetch settle，回查推迟到 settle 之后，避免慢网络下读到 regenerate 前旧行
    abortStream?.();
    // 非深度停止免回查：reasoning 为 null 表示本轮未开思考，无思考耗时可回显，回查只会闪现未落库旧行的旧 model
    const local = readCachedMessage(conversationId, messageId);
    if (local && local.reasoning == null) return;
    const settled = fetchSettledRef.current;
    if (settled) await settled;
    await refreshStoppedMessageWithRetry(conversationId, messageId);
  }

  /** 停止接口失败重试一次：仍失败返回 false */
  async function requestStopWithRetry(
    conversationId: string,
    messageId: string,
    generationId?: string,
  ) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await requestStopMessage(conversationId, messageId, generationId);
        return true;
      } catch {
        // 首次失败继续重试，两次都失败由调用方提示
      }
    }
    return false;
  }

  /**
   * 软断开：切换会话/离开页面时只断开本地 SSE，不调用停止接口。服务端继续
   * 后台生成完整回答，消息保持 streaming 状态以便回到会话时自动续接；生成中
   * 会话保持转圈（generatingIds 持久化），由轮询确认生成完成后才亮未读红点。
   */
  function detachStream(stream: ActiveStream) {
    if (!isActive(stream.assistantId)) return;
    stream.detached = true;
    // 断开即落库：离开期间查询缓存持有完整正文，回到会话再由续接逻辑从头重放
    finalizeStreamContent(stream.conversationId, stream.assistantId);
    const controller = abortControllerRef.current;
    resetActiveStream();
    controller?.abort();
  }

  async function startStream({
    conversationId,
    content,
    regenerate = false,
    model,
    replaceAssistantId,
    targetMessageId,
    attachments: pendingAttachments = [],
    thinking: deepThinking = false,
  }: StartStreamOptions): Promise<void> {
    if (!prepareStream()) return;
    // 新生成接管：上一轮的「停止中」不再阻塞输入
    endStopping(conversationId);
    const now = new Date().toISOString();
    const assistantId = replaceAssistantId || createClientMessageId();
    // 重新生成复用消息 id：清掉上一世可能残留的流式条目与工具轨迹，避免正文/轨迹拼接错乱
    deleteStreamingContent(assistantId);
    setToolCalls((prev) => {
      if (!(assistantId in prev)) return prev;
      const rest = { ...prev };
      delete rest[assistantId];
      return rest;
    });
    const placeholder: Message = {
      id: assistantId,
      conversationId,
      role: 'assistant',
      content: '',
      status: 'pending',
      createdAt: now,
      regeneratedAt: regenerate ? now : null,
      model: null,
      durationMs: null,
      ttftMs: null,
      reasoningMs: null,
      reasoning: deepThinking ? '' : null,
    };

    queryClient.setQueryData<MessagePage>(messagesKey(conversationId), (current) => {
      const page: MessagePage = current ?? { items: [], hasMore: false, nextCursor: null };
      if (regenerate) {
        // 重新生成某一轮：只原地覆盖目标回复，该轮之后的消息全部保留
        const targetIndex = page.items.findIndex((item) => item.id === assistantId);
        if (targetIndex === -1) return { ...page, items: [...page.items, placeholder] };
        const target = page.items[targetIndex];
        const items = [...page.items];
        items[targetIndex] = { ...placeholder, createdAt: target.createdAt || now };
        return { ...page, items };
      }

      const userMessage: Message = {
        id: createClientMessageId(),
        conversationId,
        role: 'user',
        content,
        status: 'done',
        createdAt: now,
        attachments: pendingAttachments.length ? pendingAttachments : undefined,
      };
      return { ...page, items: [...page.items, userMessage, placeholder] };
    });

    clearFailure(assistantId);

    const stream: ActiveStream = {
      conversationId,
      assistantId,
      startedAt: Date.now(),
      // 重新生成的目标消息已落库：直接当作服务端 id，点停止无需等 meta 就能调停止接口
      serverMessageId:
        regenerate && targetMessageId && !isClientMessageId(targetMessageId)
          ? targetMessageId
          : undefined,
    };
    // 重新生成是用户主动发起的新一轮：解除此前的「停止」标记，允许后续正常续接
    stoppedMessageIdsRef.current.delete(assistantId);
    patchStoppedIds((ids) => delete ids[assistantId]);
    const controller = openStream(stream);

    metaModelRef.current = null;
    let markFetchSettled: () => void = () => {};
    fetchSettledRef.current = new Promise<void>((resolve) => {
      markFetchSettled = resolve;
    });

    try {
      const result = await streamConversationMessage({
        conversationId,
        content,
        regenerate,
        model,
        messageId: regenerate ? targetMessageId : undefined,
        attachmentIds: regenerate ? undefined : pendingAttachments.map((item) => item.id),
        thinking: deepThinking,
        signal: controller.signal,
        onMeta: (meta: StreamMeta) => {
          metaModelRef.current = meta.model || null;
          // 记录服务端消息 id 与本次生成代次，供「停止」精确取消这一轮
          stream.serverMessageId = meta.messageId;
          stream.generationId = meta.generationId;
          // 失败/停止时据此把占位 id 纠正为服务端 id，重试才能定位到该轮
          if (meta.messageId && meta.messageId !== assistantId) {
            serverMessageIdsRef.current[assistantId] = meta.messageId;
          }
          if (meta.userMessageId) {
            replaceTempUserMessageId(conversationId, assistantId, meta.userMessageId);
          }
          if (stream.pendingStop) {
            // 停止意图早于 meta：拿到服务端 id 立即调停止接口，再断开 SSE
            clearPendingStopTimer();
            rememberStopped(meta.messageId);
            void stopOnServer(
              conversationId,
              meta.messageId,
              meta.generationId,
              () => controller.abort(),
            ).finally(() => controller.abort());
            return;
          }
          // 停止/切换后活动流已被接管：迟到的 meta 只回写 model（停止后免回查，本地是新 model 的唯一来源）
          if (!isActive(assistantId)) {
            updateMessage(conversationId, assistantId, (item) => ({ ...item, model: meta.model }));
            return;
          }
          updateMessage(conversationId, assistantId, (item) => ({
            ...item,
            status: 'streaming',
            model: meta.model,
            // RAG 引用随 meta 一次性到达；空数组（未开启 RAG / 未命中）不覆盖已有值
            ...(meta.references?.length ? { references: meta.references } : {}),
          }));
        },
        ...chunkHandlers(conversationId, assistantId),
      }).finally(() => markFetchSettled());

      if (!isActive(assistantId)) return;
      // 流结束：completeStream 内先回写正文再写终态，保证尾部内容完整
      completeStream(stream, result);
      clearFailure(assistantId);
      onRequestSucceeded(content, regenerate);
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) {
        if (stream.detached) {
          // 软断开：服务端仍在生成，保留 streaming 状态供回到会话时续接，不写终态
          clearActiveStream(stream);
          return;
        }
        // 中断前把 store 正文回写查询缓存，保留停止/完成前已生成的正文
        finalizeStreamContent(conversationId, assistantId);
        const stoppedId = adoptServerMessageId(conversationId, assistantId);
        // 用户点击停止时保留「已停止」；刷新/卸载等被动中断按完成保存，避免误标
        updateMessage(conversationId, stoppedId, (item) => ({
          ...item,
          status: stream.stoppedByUser ? 'stopped' : 'done',
          durationMs: item.durationMs ?? Date.now() - stream.startedAt,
        }));
        clearActiveStream(stream);
        return;
      }

      // 流已被停止/软断开接管：不再回写失败状态，也避免把旧会话草稿回显到新会话
      if (!isActive(assistantId)) return;

      // store 正文回写查询缓存后再写失败态，保留失败前已生成的正文
      finalizeStreamContent(conversationId, assistantId);
      // 失败不落 done：把占位 id 纠正为服务端 id，重试才能定位到后端已存在的该轮消息
      const failedId = adoptServerMessageId(conversationId, assistantId);
      const requestError = error instanceof StreamRequestError ? error : null;
      const failure: FailureInfo = {
        message: requestError?.message || '网络连接失败，请检查网络或服务状态后重试。',
        retryable: requestError?.retryable ?? true,
        content,
        conversationId,
      };
      updateMessage(conversationId, failedId, (item) => ({
        ...item,
        status: 'error',
        durationMs: Date.now() - stream.startedAt,
      }));
      setFailures((current) => ({ ...current, [failedId]: failure }));
      onRequestFailed(content, regenerate);
      clearActiveStream(stream);
      // 请求失败即生成未发生：摘除转圈
      useConversationStatusStore.getState().clearGenerating(conversationId);
    }
  }

  /**
   * 刷新/重进会话后，对仍处于 streaming 状态的助手消息续接后台生成：
   * 服务端重放事件缓冲区并续推实时 chunk，前端表现与首次发送一致。
   */
  async function resumeStream(conversationId: string, serverMessageId: string): Promise<void> {
    if (!prepareStream()) return;
    // 清掉本条消息的流式条目（随后从头重放），续接首个增量立即上屏
    deleteStreamingContent(serverMessageId);

    const stream: ActiveStream = {
      conversationId,
      assistantId: serverMessageId,
      startedAt: Date.now(),
      serverMessageId,
    };
    const controller = openStream(stream);

    // 服务端流式期间不落库正文，缓冲区从头重放；清掉可能残留的旧内容避免拼接重复
    updateMessage(conversationId, serverMessageId, (item) => ({
      ...item,
      content: '',
      reasoning: item.reasoning ?? null,
      status: 'streaming',
    }));

    metaModelRef.current = null;
    let markFetchSettled: () => void = () => {};
    fetchSettledRef.current = new Promise<void>((resolve) => {
      markFetchSettled = resolve;
    });

    try {
      const result = await resumeConversationStream({
        conversationId,
        signal: controller.signal,
        onMeta: guardFor(serverMessageId, (meta: StreamMeta) => {
          updateMessage(conversationId, serverMessageId, (item) => ({
            ...item,
            status: 'streaming',
            model: meta.model || item.model,
            ...(meta.references?.length ? { references: meta.references } : {}),
          }));
        }),
        ...chunkHandlers(conversationId, serverMessageId),
      }).finally(() => markFetchSettled());

      if (!isActive(serverMessageId)) return;
      // 有终态：回写正文与终态并刷新会话列表；无进行中任务（缓冲过期）：拉落库终态兜底
      completeStream(stream, result, result ? {} : { queryKey: messagesKey(conversationId) });
    } catch (error) {
      const aborted = controller.signal.aborted || isAbortError(error);
      // 停止/被动中断/失败都回源拉落库状态，不写失败态（停止时转圈已由 stopStreaming 摘除）
      const queryKey = aborted && stream.stoppedByUser ? null : messagesKey(conversationId);
      // 续接真失败（SSE error/网络错）即停止跟踪：摘转圈删 localStorage 条目，止住对残留 streaming 的轮询
      completeStream(stream, null, { clearGenerating: !aborted, queryKey });
    }
  }

  // URL 切换到其他会话时，软断开仍在旧会话上输出的流：
  // 服务端继续后台生成，旧会话在侧边栏展示未读红点，回到该会话时自动续接
  useEffect(() => {
    const stream = activeStreamRef.current;
    if (stream && stream.conversationId !== (activeId ?? '')) detachStream(stream);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  /** 记录用户停止过的消息：内存标记覆盖当前页面，sessionStorage 覆盖刷新后的续接判断 */
  function rememberStopped(messageId: string): void {
    stoppedMessageIdsRef.current.add(messageId);
    patchStoppedIds((ids) => {
      ids[messageId] = Date.now();
    });
  }

  /** 该消息是否被用户主动停止：自动续接需跳过，避免把已停止的消息重新接回去并清空正文 */
  function wasStoppedByUser(messageId: string): boolean {
    if (stoppedMessageIdsRef.current.has(messageId)) return true;
    // 刷新后内存标记已丢，从 sessionStorage 恢复，避免把延迟落库的 streaming 当成还在生成
    return Boolean(readStoppedIds()[messageId]);
  }

  return {
    activeStream,
    activeStreamRef,
    stopping,
    failures,
    toolCalls,
    startStream,
    resumeStream,
    stopStreaming,
    wasStoppedByUser,
  };
}
