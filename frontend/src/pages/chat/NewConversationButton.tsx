import { EditOutlined } from '@ant-design/icons';
import { Button, Tooltip } from 'antd';

interface NewConversationButtonProps {
  onClick: () => void;
}

/**
 * 新建会话图标按钮：桌面端上下文栏与移动端顶栏共用，保证图标/提示/无障碍标签一致。
 * 显隐由调用方按路由决定——/chat 空白新会话态无需再建，会话详情与看板/导入保留。
 */
export function NewConversationButton({ onClick }: NewConversationButtonProps) {
  return (
    <Tooltip title="新建会话">
      <Button
        type="text"
        className="context-icon-button"
        icon={<EditOutlined />}
        aria-label="新建会话"
        onClick={onClick}
      />
    </Tooltip>
  );
}
