export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type MessageRole = 'user' | 'assistant';

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  status: string;
  model?: string | null;
  createdAt: string;
  durationMs?: number | null;
  ttftMs?: number | null;
}

export interface StreamMeta {
  messageId: string;
  model: string;
}

export interface StreamDone {
  messageId: string;
  status: string;
  durationMs: number | null;
  ttftMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
}

export interface StreamErrorPayload {
  message: string;
  messageId?: string;
  retryable: boolean;
}
