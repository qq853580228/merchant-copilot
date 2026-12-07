/** 聊天业务相关常量 */

export const MESSAGE_MAX_LENGTH = 4000;
export const DEFAULT_CONVERSATION_TITLE = '新的经营会话';
export const DEFAULT_MODEL = 'demo-merchant-copilot';

export const MESSAGE_STATUS = {
  PENDING: 'pending',
  STREAMING: 'streaming',
  DONE: 'done',
  STOPPED: 'stopped',
  ERROR: 'error',
} as const;

export const MESSAGE_ROLE = {
  USER: 'user',
  ASSISTANT: 'assistant',
} as const;

export const STREAM_EVENT = {
  META: 'meta',
  REASONING: 'reasoning',
  DELTA: 'delta',
  DONE: 'done',
  ERROR: 'error',
} as const;
