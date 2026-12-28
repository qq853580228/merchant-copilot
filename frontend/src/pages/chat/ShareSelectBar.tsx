import { CopyOutlined, DeleteOutlined, PictureOutlined } from '@ant-design/icons';
import { Button, Checkbox, Popconfirm } from 'antd';
import type { MessageSelectMode } from './messages';

interface ShareSelectBarProps {
  mode: MessageSelectMode;
  selectedCount: number;
  allSelected: boolean;
  maxShareMessages: number;
  /** 图片分享最多覆盖的消息条数，超出后只保留链接分享 */
  maxImageMessages: number;
  imageDisabled: boolean;
  /** 还有更早的历史消息未加载：提示全选只覆盖当前可见部分 */
  hasOlderMessages: boolean;
  sharing: boolean;
  onToggleAll: () => void;
  /** 打开分享对话预览（普通 HTML），复制/下载图片时才转换 */
  onExportImage: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
}

export function ShareSelectBar({
  mode,
  selectedCount,
  allSelected,
  maxShareMessages,
  maxImageMessages,
  imageDisabled,
  hasOlderMessages,
  sharing,
  onToggleAll,
  onExportImage,
  onCopyLink,
  onDelete,
}: ShareSelectBarProps) {
  if (mode === 'share') {
    return (
      <div className="share-select-bar">
        <div className="share-select-bar-left">
          <Checkbox
            checked={allSelected}
            indeterminate={selectedCount > 0 && !allSelected}
            onChange={onToggleAll}
          >
            全选当前可见消息
          </Checkbox>
          <span className="share-select-count">
            已选 {selectedCount} / {maxShareMessages}
          </span>
          {hasOlderMessages && (
            <span className="share-select-hint">更早消息尚未加载，向上滚动可继续选择</span>
          )}
        </div>
        <div className="share-select-bar-right">
          <Button
            icon={<PictureOutlined />}
            disabled={selectedCount === 0 || imageDisabled}
            title={
              imageDisabled
                ? `图片分享最多 ${maxImageMessages} 条消息，请改用链接分享`
                : undefined
            }
            onClick={onExportImage}
          >
            分享图片
          </Button>
          <Button
            type="primary"
            icon={<CopyOutlined />}
            disabled={selectedCount === 0}
            loading={sharing}
            onClick={onCopyLink}
          >
            复制链接
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="share-select-bar">
      <div className="share-select-bar-left">
        <span className="share-select-count">已选 {selectedCount} 条</span>
      </div>
      <div className="share-select-bar-right">
        <Popconfirm
          title="确认删除勾选的消息？"
          description="删除后不可恢复"
          okText="删除"
          okButtonProps={{ danger: true }}
          cancelText="取消"
          onConfirm={onDelete}
        >
          <Button danger icon={<DeleteOutlined />} disabled={selectedCount === 0}>
            删除
          </Button>
        </Popconfirm>
      </div>
    </div>
  );
}
