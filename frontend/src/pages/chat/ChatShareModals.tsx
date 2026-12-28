import { CopyOutlined } from '@ant-design/icons';
import { Button, Input, Modal } from 'antd';
import type { RefObject } from 'react';
import type { Message } from '@/types';
import { SharePreviewModal } from './SharePreviewModal';

interface ChatShareModalsProps {
  /** 分享预览打开中 */
  previewingShare: boolean;
  /** 预览展示的消息（导出图片复用同一份 DOM，所见即所得） */
  sharePreviewMessages: Message[];
  /** 预览内容 DOM：html2canvas 转换目标，由父级持有 */
  exportRef: RefObject<HTMLDivElement>;
  /** 链接分享地址；null = 关闭状态 */
  shareUrl: string | null;
  onClosePreview: () => void;
  onCopyImage: () => Promise<void>;
  onDownloadImage: () => Promise<void>;
  /** 内容过多时禁用图片导出，仅保留链接分享 */
  imageDisabled: boolean;
  onCloseShareUrl: () => void;
  onCopyShareUrl: () => void | Promise<void>;
}

/**
 * 分享相关的浮层（从 ChatPage 抽出）：分享预览弹窗、复制链接弹窗。
 * 图片导出直接以预览弹窗内容为模板，不再额外渲染离屏卡片，避免图片与预览不一致。
 */
export function ChatShareModals({
  previewingShare,
  sharePreviewMessages,
  exportRef,
  shareUrl,
  onClosePreview,
  onCopyImage,
  onDownloadImage,
  imageDisabled,
  onCloseShareUrl,
  onCopyShareUrl,
}: ChatShareModalsProps) {
  return (
    <>
      <SharePreviewModal
        open={previewingShare}
        messages={sharePreviewMessages}
        contentRef={exportRef}
        onClose={onClosePreview}
        onCopyImage={onCopyImage}
        onDownloadImage={onDownloadImage}
        imageDisabled={imageDisabled}
      />

      <Modal
        title="分享这段会话"
        open={Boolean(shareUrl)}
        onCancel={onCloseShareUrl}
        footer={[
          <Button
            key="copy"
            type="primary"
            icon={<CopyOutlined />}
            onClick={() => onCopyShareUrl()}
          >
            复制链接
          </Button>,
        ]}
      >
        <p className="share-modal-tip">任何拿到链接的人都可以查看这段对话（只读）。</p>
        <Input
          readOnly
          value={shareUrl ?? ''}
          onFocus={(event) => event.currentTarget.select()}
        />
      </Modal>
    </>
  );
}
