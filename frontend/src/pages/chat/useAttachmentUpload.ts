import { useState } from 'react';
import { assetUrl, uploadFile } from '@/api/client';
import type { MessageAttachment } from '@/types';
import { toast } from '@/utils/toast';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
const DOCUMENT_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'xls', 'csv'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;

/**
 * 消息附件上传（从 ChatPage 抽出，行为与原实现一致）：
 * 类型/大小校验 → 上传 → 进入待发列表；上限 4 个。
 * 发送瞬间的清空、失败回显由 ChatPage 经 clear/restore 协调。
 */
export function useAttachmentUpload() {
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [uploading, setUploading] = useState(false);

  async function handleUpload(file: File) {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isImage = IMAGE_TYPES.includes(file.type) || IMAGE_EXTENSIONS.includes(extension);
    const isDocument = DOCUMENT_EXTENSIONS.includes(extension);
    if (!isImage && !isDocument) {
      toast.error('仅支持图片（PNG/JPEG/WebP/GIF）或文档（PDF/Word/Excel/CSV）');
      return;
    }
    if (isImage && file.size > MAX_IMAGE_BYTES) {
      toast.error('图片大小不能超过 5MB');
      return;
    }
    if (!isImage && file.size > MAX_DOCUMENT_BYTES) {
      toast.error('文档大小不能超过 15MB');
      return;
    }
    if (attachments.length >= 4) {
      toast.warning('一次最多上传 4 个附件');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadFile(file);
      setAttachments((current) =>
        current.length >= 4
          ? current
          : [...current, { ...uploaded, url: assetUrl(uploaded.url) }],
      );
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    } finally {
      setUploading(false);
    }
  }

  function removeAttachment(id: string) {
    setAttachments((current) => current.filter((item) => item.id !== id));
  }

  /** 失败回显：仅在列表仍为空时恢复，避免覆盖用户新上传的附件 */
  function restore(files: MessageAttachment[]) {
    setAttachments((current) => (current.length ? current : files));
  }

  function clear() {
    setAttachments([]);
  }

  return { attachments, uploading, handleUpload, removeAttachment, restore, clear };
}
