import { BellOutlined, MenuOutlined } from '@ant-design/icons';
import { Badge, Button } from 'antd';
import { BrandLogo } from '@/components/BrandLogo';
import { NewConversationButton } from './NewConversationButton';

interface ChatTopbarProps {
  /** 移动端顶栏菜单按钮：打开会话列表 Drawer */
  onOpenMenu: () => void;
  /** 是否显示新建会话：/chat 空白新会话态隐藏，会话详情与看板/导入保留 */
  showCreateConversation: boolean;
  onCreateConversation: () => void;
  /** 对话路由（/chat、/chat/:id）才显示会话标题 */
  isChatRoute: boolean;
  conversationTitle: string;
  hasActiveConversation: boolean;
  onOpenRename: () => void;
  /** 未读站内通知数（顶栏铃铛角标） */
  unreadCount: number;
  onOpenAlerts: () => void;
}

export function ChatTopbar({
  onOpenMenu,
  showCreateConversation,
  onCreateConversation,
  isChatRoute,
  conversationTitle,
  hasActiveConversation,
  onOpenRename,
  unreadCount,
  onOpenAlerts,
}: ChatTopbarProps) {
  return (
    <header className="app-topbar">
      <div className="app-brand-area">
        <Button
          type="text"
          className="app-mobile-menu-button"
          icon={<MenuOutlined />}
          onClick={onOpenMenu}
          aria-label="打开会话列表"
        />
        <BrandLogo />
        <div className="app-brand-copy">
          <div>
            <strong>掌柜</strong>
            <span>商家经营参谋</span>
          </div>
          <small>MERCHANT ADVISOR</small>
        </div>
        {/* 移动端顶栏专用（桌面隐藏）：布局对齐 PC 端上下文栏——新建会话靠左，会话标题整体居中 */}
        <div className="app-topbar-context">
          {showCreateConversation && (
            <NewConversationButton onClick={onCreateConversation} />
          )}
          <div className="context-copy">
            {isChatRoute && (
              <div
                className="context-title"
                onClick={hasActiveConversation ? onOpenRename : undefined}
                role={hasActiveConversation ? 'button' : undefined}
                tabIndex={hasActiveConversation ? 0 : undefined}
                onKeyDown={
                  hasActiveConversation
                    ? (event) => {
                        if (event.key === 'Enter' || event.key === ' ') onOpenRename();
                      }
                    : undefined
                }
                title={hasActiveConversation ? '重命名会话' : undefined}
              >
                <h2>{conversationTitle}</h2>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="app-topbar-bell">
        <Badge count={unreadCount} size="small">
          <Button type="text" icon={<BellOutlined />} onClick={onOpenAlerts} aria-label="通知" />
        </Badge>
      </div>
    </header>
  );
}
