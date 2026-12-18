import { DownOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { ComponentProps } from 'react';
import { Outlet } from 'react-router-dom';
import { Composer } from '@/components/Composer';
import { ChatHeader } from './ChatHeader';
import { ChatMessages } from './ChatMessages';
import { ShareSelectBar } from './ShareSelectBar';

interface ChatMainProps {
  /** 对话路由渲染消息区与输入框；看板/导入等子页面渲染 Outlet */
  isChatRoute: boolean;
  selectMode: ComponentProps<typeof ChatHeader>['selectMode'];
  /** 阅读模式（未贴底）且非勾选态时显示回到底部浮层 */
  isFollowing: boolean;
  onJumpToBottom: () => void;
  header: ComponentProps<typeof ChatHeader>;
  messages: ComponentProps<typeof ChatMessages>;
  /** 分享勾选条：仅勾选模式传入 */
  shareBar?: ComponentProps<typeof ShareSelectBar>;
  composer: ComponentProps<typeof Composer>;
}

export function ChatMain({
  isChatRoute,
  selectMode,
  isFollowing,
  onJumpToBottom,
  header,
  messages,
  shareBar,
  composer,
}: ChatMainProps) {
  return (
    <main className={`chat-panel ${selectMode ? 'is-share-select' : ''}`}>
      <ChatHeader {...header} />

      {isChatRoute ? (
        <>
          <div className="chat-messages-area">
            <ChatMessages {...messages} />

            {/* 阅读模式浮层：贴回末尾即隐藏） */}
            {!isFollowing && !selectMode && messages.messages.length > 0 && (
              <Button
                className="chat-jump-bottom"
                shape="circle"
                icon={<DownOutlined />}
                aria-label="回到底部"
                onClick={onJumpToBottom}
              />
            )}
          </div>

          {selectMode ? (
            shareBar && <ShareSelectBar {...shareBar} />
          ) : (
            <Composer {...composer} />
          )}
        </>
      ) : (
        /* 看板/导入等子页面：占据 ChatHeader 以下的内容区 */
        <div className="chat-subpage">
          <Outlet />
        </div>
      )}
    </main>
  );
}
