import { DEFAULT_FILE_PROMPT } from '@/constants/chat';
import type { Message, MessageAttachment, MessageSegment } from '@/types';

export type { MessageSegment };

export const conversationsKey = ['conversations'] as const;
export const messagesKey = (conversationId: string) => ['messages', conversationId] as const;

/** 消息分页大小：首屏只取最新 10 条（最新在下、更早的在上），向上滚动再取更早的页 */
export const MESSAGE_PAGE_SIZE = 10;
/** 单次分享/导出最多勾选的消息条数，避免生成的链接过长被渠道截断 */
export const MAX_SHARE_MESSAGES = 50;
/**
 * 图片分享最多覆盖的消息条数（约 15 组问答）。
 * html2canvas 需要把整列内容栅格化，内容越高耗时与画布内存增长越快：
 * 30 条时高度通常已到 6000~8000px，倍率逼近 iOS 约 16M 像素的画布上限，
 * 再多只能降倍率，出现糊图、空白图或数秒卡顿，因此超过后只提供链接分享。
 */
export const MAX_SHARE_IMAGE_MESSAGES = 30;

export interface ActiveStream {
  conversationId: string;
  assistantId: string;
  startedAt: number;
  /** 服务端返回的助手消息 id，用于主动停止时先标记停止意图 */
  serverMessageId?: string;
  /** 本次生成代次（随 meta 下发）：停止时带上，服务端只取消这一轮，不会误伤重新生成的新一轮 */
  generationId?: string;
  /** 是否由用户主动点击停止；用于与卸载/刷新导致的被动中断区分 */
  stoppedByUser?: boolean;
  /** 是否已软断开（切换会话/离开页面）：服务端继续生成，本地不再回写消息终态 */
  detached?: boolean;
  /** 停止时首条 meta 尚未到达：保留连接等拿到服务端 id 后调用停止接口 */
  pendingStop?: boolean;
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

/** 是否可进入分享：生成失败的 AI 回答不分享（与后端分享接口的过滤保持一致） */
export function isShareable(message: Message): boolean {
  if (message.deleted) return false;
  if (message.role !== 'assistant') return true;
  return message.status !== 'error' && message.status !== 'failed';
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

/** 会话列表的渲染项：正常消息（可拆分为附件/文字两段），或一段被折叠的删除痕迹 */
export type MessageDisplayItem =
  | {
      type: 'message';
      key: string;
      message: Message;
      segment: MessageSegment;
      /** 是否在气泡下方渲染时间与操作条（拆分时仅最后一段展示，避免重复） */
      showFooter: boolean;
    }
  | { type: 'deleted'; key: string; count: number };

/** 用户输入的正文是否应作为独立文字气泡展示：非空且不是仅上传文件时的占位提问 */
function hasVisibleUserContent(message: Message): boolean {
  const trimmed = message.content?.trim() ?? '';
  return trimmed.length > 0 && trimmed !== DEFAULT_FILE_PROMPT;
}

/** 两个「一问一答」分组映射内容是否一致（用于复用引用，避免流式输出期间下游列表重渲染） */
export function isSameMessageGroupMap(
  a: Map<string, string[]>,
  b: Map<string, string[]>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) {
    const other = b.get(key);
    if (!other || other.length !== value.length) return false;
    for (let i = 0; i < value.length; i += 1) {
      if (other[i] !== value[i]) return false;
    }
  }
  return true;
}

/**
 * 结构一致时复用旧的展示项对象。
 * 流式输出期间消息内容频繁变化会重建整个列表，配合 memo 的消息行
 * 可以让未变化的行跳过重渲染，避免每次 delta 都重新解析全部 Markdown。
 */
export function reuseDisplayItems(
  previous: MessageDisplayItem[] | null,
  next: MessageDisplayItem[],
): MessageDisplayItem[] {
  if (!previous || previous.length !== next.length) return next;
  return next.map((item, index) => {
    const prev = previous[index];
    if (!prev) return item;
    if (prev.type === 'deleted' && item.type === 'deleted') {
      return prev.count === item.count ? prev : item;
    }
    if (prev.type === 'message' && item.type === 'message') {
      const same =
        prev.key === item.key &&
        prev.message === item.message &&
        prev.segment === item.segment &&
        prev.showFooter === item.showFooter;
      return same ? prev : item;
    }
    return item;
  });
}

/** 把连续删除的消息折叠成一条删除痕迹；用户消息若同时含附件与可见文字，则拆成两条展示 */
export function buildMessageDisplayItems(list: Message[]): MessageDisplayItem[] {
  const items: MessageDisplayItem[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    if (!item) break;
    if (!item.deleted) {
      const hasAttachments = Boolean(item.attachments && item.attachments.length > 0);
      if (item.role === 'user' && hasAttachments && hasVisibleUserContent(item)) {
        items.push({
          type: 'message',
          key: `${item.id}-attachments`,
          message: item,
          segment: 'attachments',
          showFooter: false,
        });
        items.push({
          type: 'message',
          key: `${item.id}-content`,
          message: item,
          segment: 'content',
          showFooter: true,
        });
      } else {
        items.push({
          type: 'message',
          key: item.id,
          message: item,
          segment: item.role === 'user' && hasAttachments ? 'attachments' : 'full',
          showFooter: true,
        });
      }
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

/** /chat/:conversationId 是会话详情；/chat 是新建会话的空白态（/ 重定向到 /chat） */
export function conversationIdFromPath(pathname: string): string | null {
  const match = /^\/chat\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}
