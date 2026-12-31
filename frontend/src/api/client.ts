import { http, plainHttp, unwrap } from './http';
import { API_BASE_URL, API_PATH, REQUEST_KEY } from '@/constants/api';
import { HTTP_STATUS } from '@/constants/http';
import type { ApiResponse } from '@/types/api';
import type {
  AiModelsResponse,
  Conversation,
  ConversationPage,
  MessageAttachment,
  MessagePage,
  ShareLink,
  SharedConversation,
} from '@/types/chat';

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
  return http.post<Conversation>(API_PATH.conversations, title ? { title } : {}).then(unwrap);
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

export function changePassword(payload: { oldPassword: string; newPassword: string }): Promise<void> {
  return http.put(API_PATH.password, payload).then(() => undefined);
}

export function fetchProfile(): Promise<{ username: string; nickname: string | null; avatar: string | null }> {
  return http
    .get<{ username: string; nickname: string | null; avatar: string | null }>('/api/auth/profile')
    .then(unwrap);
}

export function updateProfile(
  displayName: string,
  avatar?: string | null,
): Promise<{ username: string; nickname: string | null; avatar: string | null }> {
  return http
    .put<{ username: string; nickname: string | null; avatar: string | null }>('/api/auth/profile', {
      displayName,
      ...(avatar !== undefined ? { avatar } : {}),
    })
    .then(unwrap);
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
 * generationId 来自 meta：停止只作用于这一轮生成，迟到的旧停止不会取消重新生成的新一轮。
 */
export function requestStopMessage(
  conversationId: string,
  messageId: string,
  generationId?: string,
): Promise<void> {
  return http
    .post(API_PATH.stopMessage(conversationId, messageId, generationId))
    .then(() => undefined);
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
  { ok: true; status: string | null } | { ok: false; notFound: boolean };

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

// 保留类型导出，避免外部 import 断裂
export type { ApiResponse };

/* ----------------------------- RAG 知识库 ----------------------------- */

export interface RagSearchHit {
  content: string;
  documentId: number | null;
  sourcePath: string | null;
  chunkIndex: number;
  score: number;
}

/** 文档入库：前端读取文件文本后以 JSON 提交（后端负责切片 + embedding） */
export function indexRagDocument(payload: {
  sourcePath: string;
  content: string;
}): Promise<{ documentId: number }> {
  return http
    .post<{ documentId: number }>('/api/rag/documents', payload)
    .then(unwrap);
}

/** 向量检索：返回命中片段（原文 + 来源文档） */
export function searchRag(query: string, signal?: AbortSignal): Promise<RagSearchHit[]> {
  return http
    .get<RagSearchHit[]>('/api/rag/search', { params: { q: query }, signal })
    .then(unwrap);
}

/** 已入库文档列表项 */
export interface RagDocumentInfo {
  documentId: number;
  sourcePath: string;
  createTime: string;
}

/** 文档列表：未删除文档，按 id 倒序 */
export function listRagDocuments(): Promise<RagDocumentInfo[]> {
  return http.get<RagDocumentInfo[]>('/api/rag/documents').then(unwrap);
}

/** 删除文档（幂等）：MySQL 软删 + Qdrant 删点，刷新列表由调用方触发 */
export function deleteRagDocument(documentId: number): Promise<void> {
  return http.delete(`/api/rag/documents/${documentId}`).then(() => undefined);
}

/** 文档预览内容：分块拼接原文；404/失败由预览页展示「文档不存在或已删除」 */
export function getRagDocumentContent(
  documentId: number,
): Promise<{ sourcePath: string; content: string }> {
  return http
    .get<{ sourcePath: string; content: string }>(`/api/rag/documents/${documentId}/content`)
    .then(unwrap);
}

/* ----------------------------- Excel 数据导入 ----------------------------- */

/** 导入结果：合法行入库数 + 错误行（row 为 Excel 表头行=1 的行号） */
export interface ImportResult {
  inserted: number;
  errors: Array<{ row: number; reason: string }>;
}

export interface ImportBatch {
  id: number;
  filename: string;
  inserted: number;
  errorCount: number;
  createdAt: string;
}

export interface ImportBatchPage {
  items: ImportBatch[];
  page: number;
  size: number;
  total: number;
  hasMore: boolean;
}

/** 下载 .xlsx 导入模板（二进制流，拦截器自动带上登录态） */
export function downloadImportTemplate(signal?: AbortSignal): Promise<Blob> {
  return http
    .get<Blob>(API_PATH.importTemplate, { responseType: 'blob', signal })
    .then((response) => response.data);
}

/** 上传 .xlsx 导入：合法行入库、错误行跳过，返回 {inserted, errors} */
export function uploadImportFile(file: File): Promise<ImportResult> {
  const form = new FormData();
  form.append('file', file);
  return http
    .post<ImportResult>(API_PATH.importFile, form, {
      headers: { 'Content-Type': undefined },
    })
    .then(unwrap);
}

/** 导入历史（分页，page 从 0 起） */
export function listImportBatches(
  query: {
    page: number;
    size: number;
    keyword?: string;
    createdFrom?: string;
    createdTo?: string;
  },
  signal?: AbortSignal,
): Promise<ImportBatchPage> {
  return http
    .get<ImportBatchPage>(API_PATH.imports, { params: query, signal })
    .then(unwrap);
}

/* ----------------------------- 预警规则与通知 ----------------------------- */

/** 预警规则；metric：summary=近30天销售额，trend=趋势（占位） */
export interface AlertRule {
  id: number;
  merchantId: number;
  metric: 'summary' | 'trend';
  threshold: number;
  direction: 'lt' | 'gt';
  enabled: boolean;
  createdAt: string;
}

/** 站内通知（最多 100 条，按 id 倒序） */
export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export function listAlerts(signal?: AbortSignal): Promise<AlertRule[]> {
  return http.get<AlertRule[]>(API_PATH.alerts, { signal }).then(unwrap);
}

/** 新建预警规则（201 空体） */
export function createAlert(payload: Omit<AlertRule, 'id' | 'merchantId' | 'createdAt'>): Promise<void> {
  return http.post(API_PATH.alerts, payload).then(() => undefined);
}

/** 更新预警规则（200 空体） */
export function updateAlert(
  id: number,
  payload: Omit<AlertRule, 'id' | 'merchantId' | 'createdAt'>,
): Promise<void> {
  return http.put(API_PATH.alert(id), payload).then(() => undefined);
}

export function deleteAlert(id: number): Promise<void> {
  return http.delete(API_PATH.alert(id)).then(() => undefined);
}

export function listNotifications(signal?: AbortSignal): Promise<NotificationItem[]> {
  return http
    .get<NotificationItem[]>(API_PATH.notifications, { requestKey: REQUEST_KEY.notifications, signal })
    .then(unwrap);
}

export function markAllNotificationsRead(): Promise<void> {
  return http.post(API_PATH.notificationsReadAll).then(() => undefined);
}
