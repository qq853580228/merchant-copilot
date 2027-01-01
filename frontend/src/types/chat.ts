import type { RagReference } from './sse';

export interface Conversation {
  id: string;
  title: string;
  pinned: boolean;
  shared?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationPage {
  items: Conversation[];
  page: number;
  size: number;
  total: number;
  hasMore: boolean;
}

export type MessageRole = 'user' | 'assistant';

/**
 * 单条消息在列表中的展示分段：
 * - full：附件与文字合在同一个气泡
 * - attachments：仅附件气泡
 * - content：仅文字气泡
 */
export type MessageSegment = 'full' | 'attachments' | 'content';

export type AttachmentKind = 'image' | 'document';

export interface MessageAttachment {
  id: string;
  url: string;
  name: string;
  contentType: string;
  size: number;
  /** 旧数据没有 kind，按图片处理 */
  kind?: AttachmentKind | null;
}

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  status: string;
  model?: string | null;
  createdAt: string;
  /** 最近一次重新生成时间；createdAt 保持原值用于排序与分页 */
  regeneratedAt?: string | null;
  durationMs?: number | null;
  ttftMs?: number | null;
  reasoningMs?: number | null;
  attachments?: MessageAttachment[] | null;
  reasoning?: string | null;
  /** 生成失败的用户提示文案（随消息落库），刷新后仍展示同一条报错 */
  errorMessage?: string | null;
  /** RAG 引用来源（来自流式 meta 事件，刷新后不落库） */
  references?: RagReference[] | null;
  /** 已被用户删除（软删除），仅用于在对话内展示删除痕迹 */
  deleted?: boolean;
  /** 工具调用轨迹（随助手消息落库），刷新后历史消息仍可回看 */
  toolCalls?: { name: string; status: 'start' | 'done'; error: string | null }[] | null;
}

export interface StreamMeta {
  messageId: string;
  /** 本轮用户消息在服务端持久化后的真实 id，用于替换前端的临时 id */
  userMessageId?: string;
  model: string;
  /** 本次生成代次：停止时带上，服务端据此只取消这一轮，不会误伤重新生成的新一轮 */
  generationId?: string;
  /** RAG 检索命中的引用，空数组表示未开启 RAG 或未命中 */
  references?: RagReference[];
}

export interface StreamDone {
  messageId: string;
  status: string;
  durationMs: number | null;
  ttftMs: number | null;
  reasoningMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
}

export interface StreamErrorPayload {
  message: string;
  messageId?: string;
  retryable: boolean;
}

export interface AiModel {
  id: string;
  label: string;
  description?: string | null;
  /** 模型级 aitone 开关，false 时不出现在模型下拉框 */
  aitone?: boolean | null;
  /** 是否支持思考模式（快速/专家切换），false 时隐藏思考开关 */
  reasoning?: boolean | null;
  /** 是否支持上传附件，false 时隐藏上传入口 */
  upload?: boolean | null;
}

export interface AiModelsResponse {
  provider: string;
  defaultModel: string;
  models: AiModel[];
}

export interface ShareLink {
  token: string;
}

export interface SharedConversation {
  title: string;
  createdAt: string;
  messages: Message[];
}

/** 消息游标分页：items 为旧→新，nextCursor 用于继续向上加载 */
export interface MessagePage {
  items: Message[];
  hasMore: boolean;
  nextCursor: string | null;
}
