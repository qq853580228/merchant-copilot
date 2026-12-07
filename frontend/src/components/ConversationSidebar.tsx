import {
  DeleteOutlined,
  EditOutlined,
  MessageOutlined,
  MoreOutlined,
  PlusOutlined,
  PushpinFilled,
  PushpinOutlined,
  ShareAltOutlined,
} from '@ant-design/icons';
import {
  App,
  Button,
  Dropdown,
  Empty,
  Input,
  Modal,
  Skeleton,
  type MenuProps,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { Conversation } from '@/types';
import { formatConversationTime } from '@/utils/chat';

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  total: number;
  loading: boolean;
  loadFailed: boolean;
  creating: boolean;
  deletingId: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  /** 是否展示顶部「新建经营会话」大按钮（空白新会话页隐藏，避免与页头入口重复） */
  showCreate?: boolean;
  onCreate: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => Promise<boolean>;
  onTogglePin: (id: string, pinned: boolean) => void;
  onShare?: (conversation: Conversation) => void;
  onLoadMore: () => void;
  onRetryLoad: () => void;
}

export function ConversationSidebar({
  conversations,
  activeId,
  total,
  loading,
  loadFailed,
  creating,
  deletingId,
  hasMore,
  loadingMore,
  showCreate = true,
  onCreate,
  onSelect,
  onDelete,
  onRename,
  onTogglePin,
  onShare,
  onLoadMore,
  onRetryLoad,
}: ConversationSidebarProps) {
  const { modal } = App.useApp();
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  // 滚动到底部时加载下一页
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = listRef.current;
    if (!sentinel || !root || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMore) onLoadMore();
      },
      { root, rootMargin: '120px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, onLoadMore, conversations.length]);

  function openRename(conversation: Conversation) {
    setRenameTarget(conversation);
    setRenameValue(conversation.title || '新的经营会话');
  }

  async function submitRename() {
    if (!renameTarget || renaming) return;
    setRenaming(true);
    const saved = await onRename(renameTarget.id, renameValue);
    setRenaming(false);
    if (saved) setRenameTarget(null);
  }

  function buildMenu(conversation: Conversation): MenuProps['items'] {
    return [
      ...(onShare
        ? [
            {
              key: 'share',
              icon: <ShareAltOutlined />,
              label: '分享为链接',
              onClick: () => onShare(conversation),
            },
            { type: 'divider' as const },
          ]
        : []),
      {
        key: 'rename',
        icon: <EditOutlined />,
        label: '重命名',
        onClick: () => openRename(conversation),
      },
      {
        key: 'pin',
        icon: conversation.pinned ? <PushpinOutlined /> : <PushpinFilled />,
        label: conversation.pinned ? '取消置顶' : '置顶',
        onClick: () => onTogglePin(conversation.id, !conversation.pinned),
      },
      { type: 'divider' },
      {
        key: 'delete',
        danger: true,
        icon: <DeleteOutlined />,
        label: '删除',
        onClick: () =>
          modal.confirm({
            title: '删除这个会话？',
            content: '会话中的消息将一并删除。',
            okText: '删除',
            okButtonProps: { danger: true },
            cancelText: '取消',
            onOk: () => onDelete(conversation.id),
          }),
      },
    ];
  }

  return (
    <div className="sidebar-content">
      {showCreate && (
        <div className="new-chat-wrap">
          <Button
            type="primary"
            icon={<PlusOutlined />}
            block
            size="large"
            loading={creating}
            onClick={onCreate}
          >
            新建经营会话
          </Button>
        </div>
      )}

      <div className="conversation-section-title">
        <span>最近会话</span>
        {!loading && !loadFailed && <span className="conversation-count">{total}</span>}
      </div>

      <div className="conversation-list" ref={listRef}>
        {loading && (
          <div className="conversation-skeleton">
            <Skeleton active paragraph={{ rows: 2 }} title={{ width: '72%' }} />
            <Skeleton active paragraph={{ rows: 2 }} title={{ width: '58%' }} />
            <Skeleton active paragraph={{ rows: 2 }} title={{ width: '66%' }} />
          </div>
        )}

        {loadFailed && !loading && (
          <div className="sidebar-load-error">
            <span>会话列表加载失败</span>
            <Button type="link" size="small" onClick={onRetryLoad}>
              重新加载
            </Button>
          </div>
        )}

        {!loading && !loadFailed && conversations.length === 0 && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="还没有会话，从一个经营问题开始吧"
          />
        )}

        {!loading &&
          !loadFailed &&
          conversations.map((conversation) => (
            <div
              className={`conversation-item ${activeId === conversation.id ? 'is-active' : ''}`}
              key={conversation.id}
            >
              <button
                type="button"
                className="conversation-select"
                onClick={() => onSelect(conversation.id)}
                aria-current={activeId === conversation.id ? 'page' : undefined}
              >
                <MessageOutlined className="conversation-icon" />
                <span className="conversation-copy">
                  <span className="conversation-title">
                    {conversation.pinned && (
                      <PushpinFilled className="conversation-pin" aria-label="已置顶" />
                    )}
                    <span className="conversation-title-text">
                      {conversation.title || '新的经营会话'}
                    </span>
                  </span>
                  <span className="conversation-time">
                    {formatConversationTime(conversation.updatedAt || conversation.createdAt)}
                  </span>
                </span>
              </button>
              <Dropdown
                menu={{ items: buildMenu(conversation) }}
                trigger={['click']}
                placement="bottomRight"
              >
                <Button
                  type="text"
                  size="small"
                  className="conversation-delete"
                  icon={<MoreOutlined />}
                  loading={deletingId === conversation.id}
                  aria-label={`会话操作 ${conversation.title}`}
                  onClick={(event) => event.stopPropagation()}
                />
              </Dropdown>
            </div>
          ))}

        {!loading && !loadFailed && hasMore && (
          <div className="conversation-load-more" ref={sentinelRef}>
            {loadingMore ? '加载中…' : '向下滚动加载更多'}
          </div>
        )}
      </div>

      <div className="sidebar-footnote">
        <span className="footnote-dot" />
        AI 建议仅供参考，请结合实际经营数据判断
      </div>

      <Modal
        title="重命名会话"
        open={Boolean(renameTarget)}
        okText="保存"
        cancelText="取消"
        confirmLoading={renaming}
        onOk={() => void submitRename()}
        onCancel={() => setRenameTarget(null)}
        destroyOnClose
      >
        <Input
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          onPressEnter={() => void submitRename()}
          maxLength={100}
          showCount
          autoFocus
          placeholder="输入会话标题"
        />
      </Modal>
    </div>
  );
}
