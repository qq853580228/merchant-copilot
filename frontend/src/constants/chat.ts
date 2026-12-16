/** 聊天业务相关常量 */

export const MESSAGE_MAX_LENGTH = 4000;
export const DEFAULT_CONVERSATION_TITLE = '新会话';
export const DEFAULT_MODEL = 'demo-merchant-copilot';

/** 历史遗留：早期仅上传文件时写入消息的占位提问；新消息不再写入，展示层仍识别并隐藏 */
export const DEFAULT_FILE_PROMPT = '请分析我上传的文件';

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
