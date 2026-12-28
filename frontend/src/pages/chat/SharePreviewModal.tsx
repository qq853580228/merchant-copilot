import { CopyOutlined, DownloadOutlined, ShareAltOutlined } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { Message } from '@/types';
import { getConversationTitle } from '@/utils/chat';
import { buildMessageDisplayItems } from '@/pages/chat/messages';
import { MessageList } from '@/components/MessageList';
import '@/styles/ai-widgets.css';
import { APP_ANALYSIS, APP_NAME } from '@/constants/app';
import { dateTimeFormat } from '@/utils/util';

/** 首屏立即挂载的展示项条数 */
const INITIAL_MOUNT_COUNT = 4;
/** 之后每个批次补挂的条数：整段会话一次性挂载会让弹窗打开的主线程任务长达数百毫秒 */
const MOUNT_BATCH_SIZE = 3;

interface SharePreviewModalProps {
  open: boolean;
  messages: Message[];
  /** 预览内容 DOM：导出图片时以它为模板，保证图片与弹窗展示一致 */
  contentRef: RefObject<HTMLDivElement>;
  /** 点击「复制图片」时才把下方 HTML 预览转换为图片并写入剪贴板 */
  onCopyImage: () => Promise<void>;
  /** 点击「下载图片」时才转换并保存 PNG */
  onDownloadImage: () => Promise<void>;
  /** 内容过多时禁用图片导出（转换耗时与画布体积会失控），仅保留链接分享 */
  imageDisabled: boolean;
  onClose: () => void;
}

/**
 * 分享对话预览：未操作时展示普通 HTML（与聊天页一致的气泡渲染），
 * 点击「复制图片 / 下载图片」才触发离屏转换；结果提示由 handler 统一 toast。
 */
export function SharePreviewModal({
  open,
  messages,
  contentRef,
  onCopyImage,
  onDownloadImage,
  imageDisabled,
  onClose,
}: SharePreviewModalProps) {
  const [acting, setActing] = useState(false);
  /** 已挂载的展示项条数：长会话分批挂载，避免打开弹窗时阻塞主线程 */
  const [mountedCount, setMountedCount] = useState(INITIAL_MOUNT_COUNT);

  const run = async (action: () => Promise<void>) => {
    if (acting) return;
    setActing(true);
    try {
      await action();
    } catch {
      // 失败提示由 handler 统一 toast，这里不重复弹窗
    } finally {
      setActing(false);
    }
  };

  // 分享内容排除已删除消息，再按聊天列表相同的展示项渲染
  const visibleMessages = useMemo(
    () => messages.filter((item) => !item.deleted),
    [messages],
  );
  const displayItems = useMemo(
    () => buildMessageDisplayItems(visibleMessages),
    [visibleMessages],
  );
  const empty = visibleMessages.length === 0;
  const fullyMounted = mountedCount >= displayItems.length;
  const mountedItems = useMemo(
    () => displayItems.slice(0, mountedCount),
    [displayItems, mountedCount],
  );

  // 首屏之后按批补挂剩余消息：每个批次是独立任务，弹窗立即可交互，内容在后续帧里补齐
  useEffect(() => {
    if (!open || fullyMounted) return;
    const timer = window.setTimeout(() => {
      setMountedCount((count) => Math.min(count + MOUNT_BATCH_SIZE, displayItems.length));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, fullyMounted, displayItems.length, mountedCount]);

  return (
    <Modal
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShareAltOutlined />
          <span>分享对话预览</span>
        </div>
      }
      open={open}
      onCancel={onClose}
      centered
      // 关闭动画结束后重置挂载进度，下次打开依然分批挂载
      afterClose={() => setMountedCount(INITIAL_MOUNT_COUNT)}
      footer={[
        <Button
          key="copy"
          type="primary"
          icon={<CopyOutlined />}
          loading={acting}
          disabled={empty || !fullyMounted || imageDisabled}
          onClick={() => void run(onCopyImage)}
        >
          复制图片
        </Button>,
        <Button
          key="download"
          icon={<DownloadOutlined />}
          loading={acting}
          disabled={empty || !fullyMounted || imageDisabled}
          onClick={() => void run(onDownloadImage)}
        >
          下载图片
        </Button>,
      ]}
      width={720}
    >
      <div className="share-preview-content" ref={contentRef}>
        <div className="share-preview-header">
          <h3>{APP_NAME} - 经营会话分享</h3>
          <p className="share-preview-subtitle">
            {getConversationTitle(visibleMessages[0]?.content || '分享的对话')}{' '}
            <span>·</span>{' '}
            {dateTimeFormat(visibleMessages[0]?.createdAt || Date.now())}
          </p>
        </div>
        <div className="share-preview-messages">
          {/* 预览即分享出去的样子：不带时间/操作 footer */}
          <MessageList displayItems={mountedItems} footerMode="none" />
        </div>
        <div className="share-preview-footer">
          <p>{APP_ANALYSIS}</p>
        </div>
      </div>
      {imageDisabled && (
        <p className="share-preview-image-tip">
          消息较多，导出图片容易失败或卡顿，请改用链接分享。
        </p>
      )}
    </Modal>
  );
}
