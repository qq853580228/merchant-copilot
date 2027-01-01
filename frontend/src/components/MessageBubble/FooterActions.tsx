import {
  CheckOutlined,
  CopyOutlined,
  DeleteOutlined,
  EllipsisOutlined,
  FlagOutlined,
  MutedOutlined,
  ReloadOutlined,
  ShareAltOutlined,
  SoundOutlined,
} from '@ant-design/icons';
import { Button, Dropdown, Tooltip, type MenuProps } from 'antd';
import { FeedbackButtons } from '@/components/feedback/FeedbackButtons';
import { formatMessageTime } from '@/utils/util';
import type { Message } from '@/types';

interface FooterActionsProps {
  /**
   * user：时间在前 + 复制/分享/删除；
   * assistant：复制/朗读/反馈/分享/重新生成/更多 + 时间在后
   */
  variant: 'user' | 'assistant';
  message: Message;
  copied: boolean;
  onCopy: () => void;
  /** 朗读开关（仅 assistant） */
  speaking?: boolean;
  speechSupported?: boolean;
  onSpeak?: () => void;
  onShare?: (message: Message) => void;
  onDelete?: (message: Message) => void;
  canRegenerate?: boolean;
  onRegenerate?: (message: Message) => void;
  /** 打开消息级举报弹窗（仅 assistant 的「更多」菜单） */
  onReport?: () => void;
  /** 流式/停止中：footer 只留复制 */
  copyOnly?: boolean;
}

/** 分享页等只读场景：footer 只保留一个举报入口 */
export function ReportOnlyFooter({ onReport }: { onReport: () => void }) {
  return (
    <div className="message-footer report-only-footer">
      <div className="message-actions">
        <Button
          type="text"
          size="small"
          className="message-action"
          aria-label="举报这条消息"
          icon={<FlagOutlined />}
          onClick={onReport}
        >
          举报
        </Button>
      </div>
    </div>
  );
}

/** 气泡 footer：时间展示 + 操作按钮组（用户/助手两种形态按 variant 配置） */
export function FooterActions({
  variant,
  message,
  copied,
  onCopy,
  speaking = false,
  speechSupported = false,
  onSpeak,
  onShare,
  onDelete,
  canRegenerate = false,
  onRegenerate,
  onReport,
  copyOnly = false,
}: FooterActionsProps) {
  const timeNode = (
    <div
      className="message-metrics"
      style={variant === 'user' ? undefined : { paddingLeft: '4px' }}
    >
      <time>
        {formatMessageTime(message.regeneratedAt || message.createdAt)}
      </time>
    </div>
  );

  const copyAction = Boolean(message.content) && (
    <Tooltip title={copied ? '已复制' : '复制'}>
      <Button
        type="text"
        size="small"
        className="message-action"
        aria-label={copied ? '已复制' : '复制'}
        icon={copied ? <CheckOutlined /> : <CopyOutlined />}
        onClick={onCopy}
      />
    </Tooltip>
  );

  const shareAction = Boolean(onShare) && (
    <Tooltip title="分享">
      <Button
        type="text"
        size="small"
        className="message-action"
        aria-label="分享"
        icon={<ShareAltOutlined />}
        onClick={() => onShare?.(message)}
      />
    </Tooltip>
  );

  if (variant === 'user') {
    return (
      <div className="message-footer user-message-footer">
        {timeNode}
        <div className="message-actions">
          {copyAction}
          {shareAction}
          {onDelete && (
            <Tooltip title="删除">
              <Button
                type="text"
                size="small"
                className="message-action"
                aria-label="删除"
                icon={<DeleteOutlined />}
                onClick={() => onDelete(message)}
              />
            </Tooltip>
          )}
        </div>
      </div>
    );
  }

  if (copyOnly) {
    return (
      <div className="message-footer">
        <div className="message-actions">{copyAction}</div>
      </div>
    );
  }

  /**
   * 「更多」下拉：删除移入其中，举报对消息级开放。
   * 删除只看回调是否传入——停止生成时正文可能为空，但仍要能删掉这条空回答。
   */
  const moreItems: MenuProps['items'] = [
    ...(onDelete
      ? [
          {
            key: 'delete',
            icon: <DeleteOutlined />,
            label: '删除',
            danger: true,
          },
        ]
      : []),
    {
      key: 'report',
      icon: <FlagOutlined />,
      label: '反馈与举报',
    },
  ];
  const handleMoreClick: MenuProps['onClick'] = ({ key }) => {
    if (key === 'delete') onDelete?.(message);
    if (key === 'report') onReport?.();
  };

  return (
    <div className="message-footer">
      <div className="message-actions">
        {copyAction}
        {speechSupported && Boolean(message.content) && (
          <Tooltip title={speaking ? '停止朗读' : '朗读'}>
            <Button
              type="text"
              size="small"
              className="message-action"
              aria-label={speaking ? '停止朗读' : '朗读'}
              icon={speaking ? <MutedOutlined /> : <SoundOutlined />}
              onClick={onSpeak}
            />
          </Tooltip>
        )}
        {Boolean(message.content) && <FeedbackButtons messageId={message.id} />}
        {Boolean(onShare) && Boolean(message.content) && shareAction}
        {canRegenerate && (
          <Tooltip title="重新生成">
            <Button
              type="text"
              size="small"
              className="message-action"
              aria-label="重新生成"
              icon={<ReloadOutlined />}
              onClick={() => onRegenerate?.(message)}
            />
          </Tooltip>
        )}
        <Dropdown menu={{ items: moreItems, onClick: handleMoreClick }} trigger={['click']}>
          <Button
            type="text"
            size="small"
            className="message-action"
            aria-label="更多操作"
            title="更多"
            icon={<EllipsisOutlined />}
          />
        </Dropdown>
      </div>
      {timeNode}
    </div>
  );
}
