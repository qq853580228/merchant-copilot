import type { MessageAttachment } from '@/types/chat';

/** 旧数据没有 kind 字段，按图片处理 */
export function isImageAttachment(attachment: Pick<MessageAttachment, 'kind'>): boolean {
  return attachment.kind !== 'document';
}
