import { http, plainHttp, refreshAccessToken, unwrap } from './http';
import { parseSseData, SseParser, type SseEvent } from './sse';
import { API_BASE_URL, API_PATH, REQUEST_KEY } from '@/constants/api';
import { STREAM_EVENT } from '@/constants/chat';
import { HTTP_STATUS } from '@/constants/http';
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

export type LatestMessageStatus =
  | { ok: true; status: string | null }
  | { ok: false; notFound: boolean };

/**
 * 轮询用：静默读取会话最新一条消息的状态，检测后台生成是否完成。
 * - ok + status：最新消息状态（null 表示会话还没有消息）
 * - ok + notFound：会话已删除/无权限，调用方应停止跟踪
 * - !ok：网络瞬断等临时失败，调用方下轮再试
 */
export async function fetchLatestMessageStatus(
  conversationId: string,
): Promise<LatestMessageStatus> {
  try {
    const page = await http
      .get<MessagePage>(API_PATH.messagePage(conversationId), {
        params: { limit: 1 },
        silent: true,
      })
      .then(unwrap);
    const last = page.items[page.items.length - 1];
    return { ok: true, status: last ? last.status : null };
  } catch (error) {
    const status = (error as { response?: { status?: number } }).response?.status;
    return {
      ok: false,
      notFound: status === HTTP_STATUS.NOT_FOUND || status === HTTP_STATUS.FORBIDDEN,
    };
  }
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

/* --------------------------- 反馈与举报 --------------------------- */

/** 点赞/点踩；liked 为空表示撤销已有反馈 */
export function submitFeedback(input: {
  messageId: string;
  liked: boolean | null;
  reason?: string;
}): Promise<void> {
  return http.post(API_PATH.feedback, input).then(() => undefined);
}

/** 举报消息（AI 回答/用户消息）或整段对话；分享页可匿名提交 */
export function submitReport(input: {
  targetType: 'MESSAGE' | 'CONVERSATION';
  targetId: string;
  category: string;
  detail?: string;
}): Promise<void> {
  return http.post(API_PATH.report, input).then(() => undefined);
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

/** 流式事件回调：meta 一次性到达（含 messageId/模型/RAG 引用），delta/reasoning 逐块追加 */
interface StreamEventHandlers {
  onMeta: (meta: StreamMeta) => void;
  onReasoning: (reasoning: string) => void;
  onDelta: (content: string) => void;
}

function createStreamEventHandler({
  onMeta,
  onReasoning,
  onDelta,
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

  const result = await readSseStream(response, createStreamEventHandler({ onMeta, onReasoning, onDelta }));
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
  onDelta,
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

  return readSseStream(response, createStreamEventHandler({ onMeta, onReasoning, onDelta }));
}

// 保留类型导出，避免外部 import 断裂
export type { ApiResponse };
