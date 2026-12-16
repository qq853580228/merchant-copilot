import {
  EditOutlined,
  FlagOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  EllipsisOutlined,
  ShareAltOutlined,
} from '@ant-design/icons';
import { Button, Checkbox, Dropdown, Popover, Tooltip } from 'antd';
import { useState, type ReactNode } from 'react';
import { ReportModal } from '@/components/report/ReportModal';
import type { MessageSelectMode } from './messages';

interface ChatHeaderProps {
  selectMode: MessageSelectMode | null;
  onExitSelect: () => void;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  onCollapseSidebar: () => void;
  onCreateConversation: () => void;
  /** 收起侧边栏后悬浮展示的会话列表 */
  sidebar: ReactNode;
  title: string;
  activeConversationId: string | null;
  hasActiveConversation: boolean;
  shareEnabled: boolean;
  sharing: boolean;
  onToggleShare: (checked: boolean) => void;
  onOpenSharePreview: () => void;
}

export function ChatHeader({
  selectMode,
  onExitSelect,
  sidebarCollapsed,
  onExpandSidebar,
  onCollapseSidebar,
  onCreateConversation,
  sidebar,
  title,
  activeConversationId,
  hasActiveConversation,
  shareEnabled,
  sharing,
  onToggleShare,
  onOpenSharePreview,
}: ChatHeaderProps) {
  /** 对话级「反馈与举报」弹窗 */
  const [reportOpen, setReportOpen] = useState(false);

  if (selectMode) {
    return (
      <div className="chat-context-bar is-selecting">
        <span className="chat-select-title">选择对话</span>
        <Button type="text" onClick={onExitSelect}>
          取消
        </Button>
      </div>
    );
  }

  return (
    <div className="chat-context-bar">
      <div className="context-left">
        {sidebarCollapsed ? (
          <Popover
            trigger="hover"
            placement="bottomLeft"
            arrow={false}
            styles={{ body: { padding: 0 } }}
            content={<div className="chat-sidebar-popover">{sidebar}</div>}
          >
            <Button
              type="text"
              className="context-icon-button context-sidebar-toggle"
              icon={<MenuUnfoldOutlined />}
              aria-label="展开侧边栏"
              onClick={onExpandSidebar}
            />
          </Popover>
        ) : (
          <Tooltip title="收起侧边栏">
            <Button
              type="text"
              className="context-icon-button context-sidebar-toggle"
              icon={<MenuFoldOutlined />}
              aria-label="收起侧边栏"
              onClick={onCollapseSidebar}
            />
          </Tooltip>
        )}
        <Tooltip title="新建会话">
          <Button
            type="text"
            className="context-icon-button"
            icon={<EditOutlined />}
            aria-label="新建会话"
            onClick={onCreateConversation}
          />
        </Tooltip>
      </div>
      <div className="context-copy">
        <div className="context-title">
          {/* <ThunderboltFilled /> */}
          <h2>{title}</h2>
        </div>
      </div>
      <div className="chat-context-actions">
        {hasActiveConversation && (
          <>
            <Tooltip title="允许通过链接分享这段会话">
              <span className="chat-share-toggle">
                <Checkbox
                  checked={shareEnabled}
                  disabled={sharing}
                  onChange={(event) => onToggleShare(event.target.checked)}
                >
                  分享
                </Checkbox>
              </span>
            </Tooltip>
            {shareEnabled && (
              <Tooltip title="预览并分享对话">
                <Button
                  type="text"
                  className="chat-share-button"
                  icon={<ShareAltOutlined />}
                  aria-label="预览并分享对话"
                  loading={sharing}
                  onClick={onOpenSharePreview}
                />
              </Tooltip>
            )}
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'report-conversation',
                    icon: <FlagOutlined />,
                    label: '反馈与举报',
                  },
                ],
                onClick: ({ key }) => {
                  if (key === 'report-conversation') setReportOpen(true);
                },
              }}
              trigger={['click']}
            >
              <Button
                type="text"
                className="context-icon-button"
                aria-label="更多操作"
                title="更多"
                icon={<EllipsisOutlined />}
              />
            </Dropdown>
            {activeConversationId && (
              <ReportModal
                open={reportOpen}
                onClose={() => setReportOpen(false)}
                targetType="CONVERSATION"
                targetId={activeConversationId}
                title="反馈与举报"
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
