import { refreshAccessToken } from './http';
import { parseSseData, SseParser, type SseEvent } from './sse';
import { API_BASE_URL, API_PATH } from '@/constants/api';
import { STREAM_EVENT } from '@/constants/chat';
import { useAuthStore } from '@/store/auth';
import type { StreamDone, StreamMeta } from '@/types/chat';
import { buildAuthorizationHeader } from '@/utils/token';

export class StreamRequestError extends Error {
  constructor(
    message: string,
    public readonly messageId?: string,
    public readonly retryable = true,
  ) {
    super(message);
    this.name = 'StreamRequestError';
  }
}

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function getResponseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    if (body.message) return body.message;
  } catch {
    // 非 JSON 错误响应用状态文案兜底
  }
  return `请求失败（HTTP ${response.status}），请稍后重试。`;
}

/* ------------------------------- 流式请求 ------------------------------- */

interface StreamMessageOptions {
  conversationId: string;
  content: string;
  regenerate?: boolean;
  model?: string;
  attachmentIds?: string[];
  thinking?: boolean;
  /** 重新生成时指定目标助手消息，后端据此定位对应轮次 */
  messageId?: string;
  signal: AbortSignal;
  onMeta: (meta: StreamMeta) => void;
  onReasoning: (content: string) => void;
  /** reasoning_end 到达：思考完全结束（无载荷） */
  onReasoningEnd?: () => void;
  onDelta: (content: string) => void;
  /** tool_call 原样透传（不做解析），由 useChatStream 收集并兜底解析失败 */
  onToolCall?: (raw: string) => void;
}

/** SSE 事件 data 统一信封（PRODUCT_PLAN §1.9）：HTTP 与 SSE 同形状 */
interface StreamEnvelope<T> {
  code: number;
  data: T | null;
  message: string;
}

function decodeEnvelope<T>(event: SseEvent): StreamEnvelope<T> {
  try {
    return parseSseData<StreamEnvelope<T>>(event.data);
  } catch {
    throw new StreamRequestError('服务返回了无法解析的数据，请重试。', undefined, true);
  }
}

function decodeEvent<T>(event: SseEvent): T {
  return decodeEnvelope<T>(event).data as T;
}

/** 带鉴权的 fetch：401 时触发一次无感刷新后重放（与 axios 层共享单例刷新） */
async function fetchWithAuth(url: string, init: RequestInit, retried = false): Promise<Response> {
  const token = useAuthStore.getState().accessToken;
  const response = await fetch(url, {
    ...init,
    headers: {
      ...init.headers,
      ...buildAuthorizationHeader(token),
    },
  });

  if (response.status === 401 && !retried) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return fetchWithAuth(
        url,
        {
          ...init,
          headers: { ...init.headers, ...buildAuthorizationHeader(newToken) },
        },
        true,
      );
    }
  }
  return response;
}

/** 流式事件回调：meta 一次性到达（含 messageId/模型/RAG 引用），delta/reasoning 逐块追加 */
interface StreamEventHandlers {
  onMeta: (meta: StreamMeta) => void;
  onReasoning: (reasoning: string) => void;
  /** reasoning_end 到达：思考完全结束（无载荷） */
  onReasoningEnd?: () => void;
  onDelta: (content: string) => void;
  /** tool_call 原样透传（不做解析），由 useChatStream 收集并兜底解析失败 */
  onToolCall?: (raw: string) => void;
}

function createStreamEventHandler({
  onMeta,
  onReasoning,
  onReasoningEnd,
  onDelta,
  onToolCall,
}: StreamEventHandlers): (event: SseEvent) => StreamDone | null {
  return (event) => {
    if (event.event === STREAM_EVENT.META) {
      onMeta(decodeEvent<StreamMeta>(event));
      return null;
    }
    if (event.event === STREAM_EVENT.REASONING) {
      onReasoning(decodeEvent<{ content: string }>(event).content);
      return null;
    }
    if (event.event === 'reasoning_end') {
      onReasoningEnd?.();
      return null;
    }
    if (event.event === STREAM_EVENT.DELTA) {
      onDelta(decodeEvent<{ content: string }>(event).content);
      return null;
    }
    if (event.event === 'tool_call') {
      // 信封内层仍是 §1.4 冻结载荷，重序列化后透传，下游解析契约不变
      onToolCall?.(JSON.stringify(decodeEnvelope(event).data));
      return null;
    }
    if (event.event === STREAM_EVENT.DONE) return decodeEvent<StreamDone>(event);
    if (event.event === STREAM_EVENT.ERROR) {
      const envelope = decodeEnvelope<null>(event);
      throw new StreamRequestError(envelope.message || '生成失败，请重试。');
    }
    return null;
  };
}

/** 读取 SSE 响应体并逐事件分发；收到 done 提前结束并返回，流自然断开返回 null */
async function readSseStream(
  response: Response,
  handleEvent: (event: SseEvent) => StreamDone | null,
): Promise<StreamDone | null> {
  if (!response.body) {
    throw new StreamRequestError('当前浏览器未收到可读取的流式响应，请重试。', undefined, true);
  }

  const reader = response.body.getReader();
  const parser = new SseParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      for (const event of parser.push(value)) {
        const result = handleEvent(event);
        if (result) {
          await reader.cancel().catch(() => undefined);
          return result;
        }
      }
    }

    for (const event of parser.end()) {
      const result = handleEvent(event);
      if (result) return result;
    }
  } finally {
    reader.releaseLock();
  }
  return null;
}

export async function streamConversationMessage({
  conversationId,
  content,
  regenerate = false,
  model,
  attachmentIds,
  thinking,
  messageId,
  signal,
  onMeta,
  onReasoning,
  onReasoningEnd,
  onDelta,
  onToolCall,
}: StreamMessageOptions): Promise<StreamDone> {
  const response = await fetchWithAuth(apiUrl(API_PATH.streamMessage(conversationId)), {
    method: 'POST',
    headers: {
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      content,
      ...(model ? { model } : {}),
      ...(regenerate ? { regenerate: true } : {}),
      ...(regenerate && messageId ? { messageId } : {}),
      ...(attachmentIds?.length ? { attachmentIds } : {}),
      ...(thinking ? { thinking: true } : {}),
    }),
    signal,
  });

  if (!response.ok) {
    throw new StreamRequestError(
      await getResponseError(response),
      undefined,
      response.status >= 500 || response.status === 429,
    );
  }

  const result = await readSseStream(
    response,
    createStreamEventHandler({ onMeta, onReasoning, onReasoningEnd, onDelta, onToolCall }),
  );
  if (result) return result;
  throw new StreamRequestError('连接在回答完成前中断，请重试。', undefined, true);
}

export interface ResumeStreamOptions extends StreamEventHandlers {
  conversationId: string;
  signal?: AbortSignal;
}

/**
 * 刷新/重进会话后续接后台生成中的流：重放服务端事件缓冲区并续接实时推送。
 * 返回 null 表示服务端没有该会话的进行中任务（缓冲区为空或已过期），
 * 调用方应 refetch 消息拿落库终态，而不是当作失败。
 */
export async function resumeConversationStream({
  conversationId,
  signal,
  onMeta,
  onReasoning,
  onReasoningEnd,
  onDelta,
  onToolCall,
}: ResumeStreamOptions): Promise<StreamDone | null> {
  const response = await fetchWithAuth(apiUrl(API_PATH.sseResume(conversationId)), {
    headers: { Accept: 'text/event-stream' },
    signal,
  });

  if (!response.ok) {
    throw new StreamRequestError(
      await getResponseError(response),
      undefined,
      response.status >= 500 || response.status === 429,
    );
  }

  return readSseStream(response, createStreamEventHandler({ onMeta, onReasoning, onReasoningEnd, onDelta, onToolCall }));
}
