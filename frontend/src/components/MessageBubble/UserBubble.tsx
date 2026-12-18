import { Image } from 'antd';
import type { ReactNode } from 'react';
import { assetUrl } from '@/api/client';
import { AttachmentIcon } from '@/components/AttachmentIcon';
import { AttachmentPreviewGroup } from '@/components/AttachmentPreviewGroup';
import { FooterActions } from '@/components/MessageBubble/FooterActions';
import type { Message, MessageAttachment, MessageSegment } from '@/types';
import { isImageAttachment } from '@/utils/attachments';
import { Link } from 'react-router-dom';

interface UserBubbleProps {
  message: Message;
  segment: MessageSegment;
  showFooter: boolean;
  footerMode: 'full' | 'report-only' | 'none';
  copied: boolean;
  onCopy: () => void;
  onShare?: (message: Message) => void;
  onDelete?: (message: Message) => void;
  /** 点击非图片附件时在侧边预览；未传入时退化为原下载行为 */
  onPreviewAttachment?: (attachment: MessageAttachment) => void;
  /** report-only 形态的举报 footer（由外层统一渲染） */
  reportOnlyFooter: ReactNode;
  /** 消息级举报弹窗（由外层统一渲染） */
  reportModal: ReactNode;
}

/** 用户消息分支：附件 + 文本 + footer（full / report-only） */
export function UserBubble({
  message,
  segment,
  showFooter,
  footerMode,
  copied,
  onCopy,
  onShare,
  onDelete,
  onPreviewAttachment,
  reportOnlyFooter,
  reportModal,
}: UserBubbleProps) {
  const renderAttachments = segment === 'full' || segment === 'attachments';
  const renderContent = segment === 'full' || segment === 'content';
  const attachments = renderAttachments ? message.attachments : null;
  const showAttachments = Boolean(attachments && attachments.length > 0);
  const showContent = renderContent && Boolean(message.content);
  if (!showAttachments && !showContent) return null;
  return (
    <article className="user-message">
      <div className="user-message-main">
        <div className="user-bubble">
          {attachments && attachments.length > 0 && (
            <div className="user-attachments" style={{ marginBottom: showContent ? '12px' : 0 }}>
              <AttachmentPreviewGroup>
                {attachments.map((attachment) =>
                  isImageAttachment(attachment) ? (
                    <div key={attachment.id} className="user-attachment">
                      <Image
                        key={attachment.id}
                        src={attachment.url}
                        alt={attachment.name}
                        preview={{ mask: '预览' }}
                      />
                    </div>
                  ) : onPreviewAttachment ? (
                    <button
                      key={attachment.id}
                      type="button"
                      className="user-attachment-doc"
                      title={`预览 ${attachment.name}`}
                      onClick={() => onPreviewAttachment(attachment)}
                    >
                      <span className="user-attachment-doc-icon">
                        <AttachmentIcon name={attachment.name} />
                      </span>
                      <span className="user-attachment-doc-name">{attachment.name}</span>
                    </button>
                  ) : (
                    <Link
                      key={attachment.id}
                      className="user-attachment-doc"
                      to={assetUrl(attachment.url)}
                      target="_blank"
                      rel="noreferrer"
                      download={attachment.name}
                      title={attachment.name}
                    >
                      <span className="user-attachment-doc-icon">
                        <AttachmentIcon name={attachment.name} />
                      </span>
                      <span className="user-attachment-doc-name">{attachment.name}</span>
                    </Link>
                  ),
                )}
              </AttachmentPreviewGroup>
            </div>
          )}
          {showContent && (
            <div className="user-message-content">
              <div className="user-message-content-wrap">
                <div className="user-message-content-wrap-text">{message.content}</div>
              </div>
            </div>
          )}
        </div>
        {showFooter && footerMode === 'report-only' && reportOnlyFooter}
        {showFooter && footerMode === 'full' && (
          <FooterActions
            variant="user"
            message={message}
            copied={copied}
            onCopy={onCopy}
            onShare={onShare}
            onDelete={onDelete}
          />
        )}
        {reportModal}
      </div>
    </article>
  );
}
