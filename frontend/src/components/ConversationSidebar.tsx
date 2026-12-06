import { DeleteOutlined, MessageOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Empty, Popconfirm, Skeleton } from 'antd';
import type { Conversation } from '@/types';
import { formatConversationTime } from '@/utils/chat';

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  loading: boolean;
  loadFailed: boolean;
  creating: boolean;
  deletingId: string | null;
  onCreate: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onRetryLoad: () => void;
}

export function ConversationSidebar({
  conversations,
  activeId,
  loading,
  loadFailed,
  creating,
  deletingId,
  onCreate,
  onSelect,
  onDelete,
  onRetryLoad,
}: ConversationSidebarProps) {
  return (
    <div className="sidebar-content">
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

      <div className="conversation-section-title">
        <span>最近会话</span>
        {!loading && !loadFailed && (
          <span className="conversation-count">{conversations.length}</span>
        )}
      </div>

      <div className="conversation-list">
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
                  <span className="conversation-title">{conversation.title || '新的经营会话'}</span>
                  <span className="conversation-time">
                    {formatConversationTime(conversation.updatedAt || conversation.createdAt)}
                  </span>
                </span>
              </button>
              <Popconfirm
                title="删除这个会话？"
                description="会话中的消息将一并删除。"
                okText="删除"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                onConfirm={() => onDelete(conversation.id)}
              >
                <Button
                  type="text"
                  size="small"
                  className="conversation-delete"
                  icon={<DeleteOutlined />}
                  loading={deletingId === conversation.id}
                  aria-label={`删除会话 ${conversation.title}`}
                  onClick={(event) => event.stopPropagation()}
                />
              </Popconfirm>
            </div>
          ))}
      </div>

      <div className="sidebar-footnote">
        <span className="footnote-dot" />
        AI 建议仅供参考，请结合实际经营数据判断
      </div>
    </div>
  );
}
