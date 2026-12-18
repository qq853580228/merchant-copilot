import {
  ThunderboltFilled,
  DeleteOutlined,
  EditOutlined,
  LoadingOutlined,
  LockOutlined,
  LogoutOutlined,
  MessageOutlined,
  UploadOutlined,
  EllipsisOutlined,
  PlusOutlined,
  PushpinFilled,
  PushpinOutlined,
  ShareAltOutlined,
  BookOutlined,
  SettingOutlined,
  UserOutlined,
  AuditOutlined,
} from '@ant-design/icons';
import { App, Button, Dropdown, Empty, Skeleton, type MenuProps } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BrandLogo } from '@/components/BrandLogo';
import { ChangePasswordModal } from '@/components/ChangePasswordModal';
import { RenameConversationModal } from '@/components/RenameConversationModal';
import { UserAvatar } from '@/components/UserAvatar';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';
import type { Conversation } from '@/types';
import type { User } from '@/types/auth';
// import { formatConversationTime } from '@/utils/chat';

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  total: number;
  loading: boolean;
  loadFailed: boolean;
  creating: boolean;
  deletingId: string | null;
  /** 服务端正在生成回答的会话 id（含后台生成，刷新后由持久化恢复）：操作按钮展示 loading 转圈 */
  generatingIds?: ReadonlySet<string>;
  /** 生成完成但尚未查看的会话 id：列表项展示未读红点 */
  unreadIds?: ReadonlySet<string>;
  hasMore: boolean;
  loadingMore: boolean;
  /** 当前登录用户：渲染侧边栏底部账号入口（头像 + 昵称） */
  user?: User | null;
  onCreate: () => void;
  /** 打开经营分析看板 */
  onAnalytics: () => void;
  /** 知识库入口：跳转 /knowledge */
  onKnowledge: () => void;
  /** 打开数据导入页 */
  onDataImport: () => void;
  /** 打开设置页 */
  onSettings: () => void;
  /** 打开用户管理页（仅 admin 可见） */
  onAdminUsers: () => void;
  /** 打开审计日志页（仅 admin 可见） */
  onAdminAuditLogs: () => void;
  /** 退出登录（由页面负责二次确认与本地清理） */
  onLogout: () => void;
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
  generatingIds,
  unreadIds,
  hasMore,
  loadingMore,
  user,
  onCreate,
  onAnalytics,
  onKnowledge,
  onDataImport,
  onSettings,
  onAdminUsers,
  onAdminAuditLogs,
  onLogout,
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
  const [hoverMenuId, setHoverMenuId] = useState<string | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const location = useLocation();

  /** 当前所在页面的导航项高亮（背景同悬浮色）；新建会话是动作不参与高亮 */
  function isNavActive(path: string) {
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  }
  const analyticsActive = isNavActive(ROUTE_PATH.analytics);
  const adminUsersActive = isNavActive(ROUTE_PATH.adminUsers);
  const adminAuditActive = isNavActive(ROUTE_PATH.adminAuditLogs);
  const canManage = useAuthStore((state) => state.hasPermission('sys_user'));
  const importActive = isNavActive(ROUTE_PATH.dataImport);
  const knowledgeActive = isNavActive(ROUTE_PATH.knowledge);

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

  function handleMouseEnter(id: string) {
    setHoverMenuId(id);
  }

  function handleMouseLeave() {
    setHoverMenuId(null);
  }

  return (
    <div className="sidebar-content">
      {/* 品牌区：固定在侧边栏最上方 */}
      <div className="app-brand-area sidebar-brand">
        <BrandLogo />
        <div className="app-brand-copy">
          <div>
            <strong>掌柜</strong>
            <span>商家经营参谋</span>
          </div>
          <small>MERCHANT ADVISOR</small>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="主导航">
        <Button
          type="text"
          block
          className="sidebar-nav-item"
          icon={<PlusOutlined />}
          loading={creating}
          onClick={onCreate}
        >
          新建会话
        </Button>
        <Button
          type="text"
          block
          className={`sidebar-nav-item${analyticsActive ? ' is-active' : ''}`}
          aria-current={analyticsActive ? 'page' : undefined}
          icon={<ThunderboltFilled />}
          onClick={onAnalytics}
        >
          经营分析
        </Button>
        <Button
          type="text"
          block
          className={`sidebar-nav-item${importActive ? ' is-active' : ''}`}
          aria-current={importActive ? 'page' : undefined}
          icon={<UploadOutlined />}
          onClick={onDataImport}
        >
          数据导入
        </Button>
        <Button
          type="text"
          block
          className={`sidebar-nav-item${knowledgeActive ? ' is-active' : ''}`}
          aria-current={knowledgeActive ? 'page' : undefined}
          icon={<BookOutlined />}
          onClick={onKnowledge}
        >
          知识库
        </Button>
        {canManage && (
          <>
            <Button
              type="text"
              block
              className={`sidebar-nav-item${adminUsersActive ? ' is-active' : ''}`}
              aria-current={adminUsersActive ? 'page' : undefined}
              icon={<UserOutlined />}
              onClick={onAdminUsers}
            >
              用户管理
            </Button>
            <Button
              type="text"
              block
              className={`sidebar-nav-item${adminAuditActive ? ' is-active' : ''}`}
              aria-current={adminAuditActive ? 'page' : undefined}
              icon={<AuditOutlined />}
              onClick={onAdminAuditLogs}
            >
              审计日志
            </Button>
          </>
        )}
      </nav>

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
          conversations.map((conversation) => {
            const generating = generatingIds?.has(conversation.id) ?? false;
            const unread = Boolean(unreadIds?.has(conversation.id));
            /** 悬浮时一律展示省略号，优先级高于生成中转圈 */
            const hovered = hoverMenuId === conversation.id;
            return (
              <div
                key={conversation.id}
                className={`conversation-item ${activeId === conversation.id ? 'is-active' : ''}`}
                onMouseEnter={() => handleMouseEnter(conversation.id)}
                onMouseLeave={() => handleMouseLeave()}
              >
                {/* 未读红点放在按钮外：属于会话状态而非操作，未悬浮时也要常亮、点击不误触菜单 */}
                {unread && (
                  <span className="conversation-unread-dot" aria-label="有未读内容" />
                )}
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
                      <span className="conversation-title-text" title={conversation.title}>
                        {conversation.title}
                      </span>
                    </span>
                    {/* <span className="conversation-time">
                      {formatConversationTime(conversation.updatedAt || conversation.createdAt)}
                    </span> */}
                  </span>
                </button>
                {/* 消息生成中转圈、悬浮一律省略号；点击⋯ 打开操作菜单 */}
                <Dropdown
                  menu={{ items: buildMenu(conversation) }}
                  trigger={['click']}
                  placement="bottomRight"
                >
                  <Button
                    type="text"
                    size="small"
                    className="conversation-delete"
                    icon={
                      generating && !hovered ? <LoadingOutlined spin /> : <EllipsisOutlined />
                    }
                    loading={deletingId === conversation.id}
                    aria-label={`会话操作 ${conversation.title}`}
                    title={generating ? '正在生成回答' : undefined}
                  />
                </Dropdown>
              </div>
            );
          })}

        {!loading && !loadFailed && hasMore && (
          <div className="conversation-load-more" ref={sentinelRef}>
            {loadingMore ? '加载中…' : '向下滚动加载更多'}
          </div>
        )}
      </div>

      {/* 底部账号入口：头像 + 昵称（超长省略），悬浮/点击展开含退出登录的菜单 */}
      <div className="sidebar-user">
        <Dropdown
          trigger={['hover', 'click']}
          placement="topLeft"
          menu={{
            items: [
              { key: 'settings', icon: <SettingOutlined />, label: '设置' },
              { type: 'divider' },
              { key: 'password', icon: <LockOutlined />, label: '修改密码' },
              { key: 'logout', icon: <LogoutOutlined />, label: '退出登录', danger: true },
            ],
            onClick: ({ key }) => {
              if (key === 'settings') onSettings();
              if (key === 'password') setPasswordOpen(true);
              if (key === 'logout') onLogout();
            },
          }}
        >
          <button type="button" className="sidebar-user-trigger" aria-label="账号菜单">
            <UserAvatar user={user} size={30} className="sidebar-user-avatar" />
            <span className="sidebar-user-name" title={user?.nickname || user?.username}>
              {user?.nickname || user?.username}
            </span>
          </button>
        </Dropdown>
        <Button
          type="text"
          size="small"
          className="sidebar-user-settings"
          icon={<SettingOutlined />}
          onClick={onSettings}
          aria-label="设置"
          title="设置"
        />
      </div>

      <RenameConversationModal
        open={Boolean(renameTarget)}
        initialTitle={renameTarget?.title || '新会话'}
        onSubmit={(title) => onRename(renameTarget!.id, title)}
        onClose={() => setRenameTarget(null)}
      />
      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}
