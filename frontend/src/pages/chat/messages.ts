import type { Message, MessageAttachment } from '@/types';

export const conversationsKey = ['conversations'] as const;
export const messagesKey = (conversationId: string) => ['messages', conversationId] as const;

/** 消息分页大小：首屏只取最新 10 条（最新在下、更早的在上），向上滚动再取更早的页 */
export const MESSAGE_PAGE_SIZE = 10;
/** 单次分享/导出最多勾选的消息条数，避免生成的链接过长被渠道截断 */
export const MAX_SHARE_MESSAGES = 50;

export interface ActiveStream {
  conversationId: string;
  assistantId: string;
  startedAt: number;
  /** 服务端返回的助手消息 id，用于主动停止时先标记停止意图 */
  serverMessageId?: string;
  /** 是否由用户主动点击停止；用于与卸载/刷新导致的被动中断区分 */
  stoppedByUser?: boolean;
}

export interface FailureInfo {
  message: string;
  retryable: boolean;
  content: string;
  conversationId: string;
}

export interface StartStreamOptions {
  conversationId: string;
  content: string;
  regenerate?: boolean;
  model?: string;
  replaceAssistantId?: string;
  targetMessageId?: string;
  attachments?: MessageAttachment[];
  thinking?: boolean;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

/** 「一问一答」分组：以用户提问为起点，包含其后的助手回复 */
export interface MessageGroup {
  key: string;
  messageIds: string[];
}

/**
 * 按「用户提问 + 其后的助手回答」分组。
 * 已删除的消息视为分组边界，避免某组问题或答案被删后，剩余消息被并入相邻的问答组。
 */
export function buildMessageGroups(list: Message[]): MessageGroup[] {
  const groups: MessageGroup[] = [];
  let open: MessageGroup | null = null;
  for (const item of list) {
    if (item.deleted) {
      open = null;
      continue;
    }
    if (item.role === 'user' || open === null) {
      const group: MessageGroup = { key: item.id, messageIds: [item.id] };
      groups.push(group);
      open = group;
    } else {
      open.messageIds.push(item.id);
    }
  }
  return groups;
}

/** 消息勾选模式：分享（整组原子选择）或删除（可单独取消问题/答案） */
export type MessageSelectMode = 'share' | 'delete';

/** 会话列表的渲染项：正常消息，或一段被折叠的删除痕迹 */
export type MessageDisplayItem =
  | { type: 'message'; key: string; message: Message }
  | { type: 'deleted'; key: string; count: number };

/** 把连续删除的消息折叠成一条删除痕迹 */
export function buildMessageDisplayItems(list: Message[]): MessageDisplayItem[] {
  const items: MessageDisplayItem[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    if (!item) break;
    if (!item.deleted) {
      items.push({ type: 'message', key: item.id, message: item });
      continue;
    }
    let count = 1;
    let next = index + 1;
    while (next < list.length && list[next]?.deleted) {
      count += 1;
      next += 1;
    }
    items.push({ type: 'deleted', key: `deleted-${item.id}`, count });
    index = next - 1;
  }
  return items;
}

/** /chat/:conversationId 是会话详情；/ 与 /chat 都是新建会话的空白态 */
export function conversationIdFromPath(pathname: string): string | null {
  const match = /^\/chat\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}
