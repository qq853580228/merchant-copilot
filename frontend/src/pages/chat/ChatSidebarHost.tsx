import { Drawer } from 'antd';
import type { ReactNode } from 'react';

interface ChatSidebarHostProps {
  /** 桌面侧栏与移动端 Drawer 共用的会话列表；收起时也作为 ChatHeader 悬浮内容 */
  sidebar: ReactNode;
  collapsed: boolean;
  /** 预览触发侧栏瞬时切换的去过渡计数器（详见 ChatPage sidebarSnapTick） */
  snapTick: number;
  drawerOpen: boolean;
  onCloseDrawer: () => void;
}

export function ChatSidebarHost({
  sidebar,
  collapsed,
  snapTick,
  drawerOpen,
  onCloseDrawer,
}: ChatSidebarHostProps) {
  return (
    <>
      <aside
        className={`app-desktop-sidebar${collapsed ? ' is-collapsed' : ''}${
          snapTick ? ' sidebar-no-transition' : ''
        }`}
        aria-hidden={collapsed}
      >
        {sidebar}
      </aside>
      <Drawer
        className="app-mobile-sidebar-drawer"
        placement="left"
        width={286}
        open={drawerOpen}
        onClose={onCloseDrawer}
        focusTriggerOnClose={false}
        closable={false}
        styles={{ body: { padding: 0 } }}
      >
        {sidebar}
      </Drawer>
    </>
  );
}
