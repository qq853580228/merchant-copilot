import { http, plainHttp, refreshAccessToken, unwrap } from './http';
import { parseSseData, SseParser, type SseEvent } from './sse';
import { API_BASE_URL, API_PATH, REQUEST_KEY } from '@/constants/api';
import { STREAM_EVENT } from '@/constants/chat';
import { useAuthStore } from '@/store/auth';
import type { ApiResponse } from '@/types/api';
import type {
  AiModelsResponse,
  Conversation,
  ConversationPage,
  Message,
  MessageAttachment,
  MessagePage,
  ShareLink,
  SharedConversation,
  StreamDone,
  StreamErrorPayload,
  StreamMeta,
} from '@/types/chat';
import { buildAuthorizationHeader } from '@/utils/token';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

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

/* ----------------------------- 普通 REST 请求 ----------------------------- */

interface ConversationQuery {
  page: number;
  size: number;
}

export function listConversations(
  query: ConversationQuery,
  signal?: AbortSignal,
): Promise<ConversationPage> {
  return http
    .get<ConversationPage>(API_PATH.conversations, {
      params: query,
      signal,
    })
    .then(unwrap);
}

export function createConversation(title?: string): Promise<Conversation> {
  return http
    .post<Conversation>(API_PATH.conversations, title ? { title } : {})
    .then(unwrap);
}

export function updateConversation(
  id: string,
  payload: { title?: string; pinned?: boolean },
): Promise<Conversation> {
  return http.patch<Conversation>(API_PATH.conversation(id), payload).then(unwrap);
}

export function deleteConversation(id: string): Promise<void> {
  return http.delete(API_PATH.conversation(id)).then(() => undefined);
}

/** 生成或复用会话分享令牌 */
export function createConversationShare(id: string): Promise<ShareLink> {
  return http.post<ShareLink>(API_PATH.conversationShare(id)).then(unwrap);
}

/** 关闭会话分享，原链接立即失效 */
export function disableConversationShare(id: string): Promise<void> {
  return http.delete(API_PATH.conversationShare(id)).then(() => undefined);
}

/** 公开只读分享内容：不注入登录态，也不走 401 跳转 */
export function getSharedConversation(
  token: string,
  signal?: AbortSignal,
): Promise<SharedConversation> {
  return plainHttp
    .get<SharedConversation>(API_PATH.sharedConversation(token), { signal })
    .then(unwrap);
}

export function listMessages(conversationId: string, signal?: AbortSignal): Promise<Message[]> {
  return http
    .get<Message[]>(API_PATH.messages(conversationId), {
      requestKey: REQUEST_KEY.messages(conversationId),
      signal,
    })
    .then(unwrap);
}

/** 批量删除会话内指定消息 */
export function deleteConversationMessages(
  conversationId: string,
  messageIds: string[],
): Promise<void> {
  return http
    .delete(API_PATH.messages(conversationId), { data: { messageIds } })
    .then(() => undefined);
}

/**
 * 标记用户主动停止生成：服务端会取消后台生成并把已生成内容保存为 stopped。
 * 页面刷新/关闭只中断 SSE 连接，不会调用该接口，后台会继续生成完整回答。
 */
export function requestStopMessage(conversationId: string, messageId: string): Promise<void> {
  return http.post(API_PATH.stopMessage(conversationId, messageId)).then(() => undefined);
}

/** 游标分页读取消息；before 为上一页的 nextCursor */
export function listMessagePage(
  conversationId: string,
  query: { before?: string | null; limit: number },
  signal?: AbortSignal,
): Promise<MessagePage> {
  return http
    .get<MessagePage>(API_PATH.messagePage(conversationId), {
      params: { before: query.before ?? undefined, limit: query.limit },
      signal,
    })
    .then(unwrap);
}

export function uploadFile(file: File): Promise<MessageAttachment> {
  const form = new FormData();
  form.append('file', file);
  // 交给浏览器自动生成 multipart boundary
  return http
    .post<MessageAttachment>(API_PATH.uploadFile, form, {
      headers: { 'Content-Type': undefined },
    })
    .then(unwrap);
}

/** 把后端返回的相对附件地址补上 API 域名，供 <img> 直接加载 */
export function assetUrl(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `${API_BASE_URL}${url}`;
}

export function listAiModels(signal?: AbortSignal): Promise<AiModelsResponse> {
  return http
    .get<AiModelsResponse>(API_PATH.aiModels, {
      requestKey: REQUEST_KEY.aiModels,
      signal,
    })
    .then(unwrap);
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
  onDelta: (content: string) => void;
}

function decodeEvent<T>(event: SseEvent): T {
  try {
    return parseSseData<T>(event.data);
  } catch {
    throw new StreamRequestError('服务返回了无法解析的数据，请重试。', undefined, true);
  }
}

/** 带鉴权的 fetch：401 时触发一次无感刷新后重放（与 axios 层共享单例刷新） */
async function fetchWithAuth(
  url: string,
  init: RequestInit,
  retried = false,
): Promise<Response> {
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
  onDelta,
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
  if (!response.body) {
    throw new StreamRequestError('当前浏览器未收到可读取的流式响应，请重试。', undefined, true);
  }

  const reader = response.body.getReader();
  const parser = new SseParser();

  const handleEvent = (event: SseEvent): StreamDone | null => {
    if (event.event === STREAM_EVENT.META) {
      onMeta(decodeEvent<StreamMeta>(event));
      return null;
    }
    if (event.event === STREAM_EVENT.REASONING) {
      onReasoning(decodeEvent<{ content: string }>(event).content);
      return null;
    }
    if (event.event === STREAM_EVENT.DELTA) {
      onDelta(decodeEvent<{ content: string }>(event).content);
      return null;
    }
    if (event.event === STREAM_EVENT.DONE) return decodeEvent<StreamDone>(event);
    if (event.event === STREAM_EVENT.ERROR) {
      const error = decodeEvent<StreamErrorPayload>(event);
      throw new StreamRequestError(
        error.message || '生成失败，请重试。',
        error.messageId,
        error.retryable,
      );
    }
    return null;
  };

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

  throw new StreamRequestError('连接在回答完成前中断，请重试。', undefined, true);
}

// 保留类型导出，避免外部 import 断裂
export type { ApiResponse };
