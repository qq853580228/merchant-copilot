import { CopyOutlined } from '@ant-design/icons';
import { Button, Input, Modal } from 'antd';
import type { RefObject } from 'react';
import { MessageList } from '@/components/MessageList';
import type { Message } from '@/types';
import type { MessageDisplayItem } from './messages';
import { SharePreviewModal } from './SharePreviewModal';
import { APP_ANALYSIS, APP_NAME } from '@/constants/app';

interface ChatShareModalsProps {
  /** 分享预览打开中（同时驱动离屏导出卡片挂载） */
  previewingShare: boolean;
  /** 预览展示的消息与解析后的展示项（所见即所得，导出卡片复用同一份） */
  sharePreviewMessages: Message[];
  sharePreviewDisplayItems: MessageDisplayItem[];
  /** 离屏导出卡片 DOM：html2canvas 转换目标，由父级持有 */
  exportRef: RefObject<HTMLDivElement>;
  /** 链接分享地址；null = 关闭状态 */
  shareUrl: string | null;
  onClosePreview: () => void;
  onCopyImage: () => Promise<void>;
  onDownloadImage: () => Promise<void>;
  onCloseShareUrl: () => void;
  onCopyShareUrl: () => void | Promise<void>;
}

/**
 * 分享相关的三个浮层（从 ChatPage 抽出，结构与原实现一致）：
 * 离屏导出卡片（预览打开期间挂载在视口外）、分享预览弹窗、复制链接弹窗。
 */
export function ChatShareModals({
  previewingShare,
  sharePreviewMessages,
  sharePreviewDisplayItems,
  exportRef,
  shareUrl,
  onClosePreview,
  onCopyImage,
  onDownloadImage,
  onCloseShareUrl,
  onCopyShareUrl,
}: ChatShareModalsProps) {
  return (
    <>
      {/* 离屏导出卡片：预览打开期间挂载在视口外，点击复制/下载时才由 html2canvas 转换 */}
      {previewingShare && sharePreviewDisplayItems.length > 0 && (
        <div className="share-export-capture" aria-hidden="true">
          <div className="share-export-card" ref={exportRef}>
            <div className="share-export-head">
              <span className="share-export-brand">{APP_NAME}</span>
              <span className="share-export-sub">经营会话分享</span>
            </div>
            <div className="share-export-messages">
              <MessageList displayItems={sharePreviewDisplayItems} />
            </div>
            <div className="share-export-foot">{APP_ANALYSIS}</div>
          </div>
        </div>
      )}

      <SharePreviewModal
        open={previewingShare}
        messages={sharePreviewMessages}
        onClose={onClosePreview}
        onCopyImage={onCopyImage}
        onDownloadImage={onDownloadImage}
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
