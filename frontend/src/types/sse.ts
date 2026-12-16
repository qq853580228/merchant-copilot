/** SSE 流式事件类型：与后端 ChatEventPayloads / StreamTaskService 缓冲区格式对齐 */

export interface SseMeta {
  messageId: string;
  userMessageId: string;
  model: string;
}

export interface SseDelta {
  content: string;
}

export interface SseReasoning {
  content: string;
}

export interface SseDone {
  messageId: string;
  status: string;
  durationMs?: number;
  ttftMs?: number;
  reasoningMs?: number;
}

export interface SseError {
  message: string;
  messageId?: string;
  retryable?: boolean;
}

export interface RagReference {
  documentId: string | number;
  sourcePath: string;
  chunkIndex: number;
  content: string;
  score?: number;
}

export interface SseChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  references?: RagReference[];
  status?: 'streaming' | 'done' | 'error' | 'stopped';
  model?: string;
  ttftMs?: number;
  durationMs?: number;
}

export type SseEventName = 'meta' | 'reasoning' | 'delta' | 'done' | 'error';