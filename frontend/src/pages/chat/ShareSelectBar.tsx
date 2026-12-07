import { CopyOutlined, DeleteOutlined, PictureOutlined } from '@ant-design/icons';
import { Button, Checkbox, Popconfirm } from 'antd';
import type { MessageSelectMode } from './messages';

interface ShareSelectBarProps {
  mode: MessageSelectMode;
  selectedCount: number;
  allSelected: boolean;
  maxShareMessages: number;
  exporting: boolean;
  sharing: boolean;
  onToggleAll: () => void;
  onExportImage: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
}

export function ShareSelectBar({
  mode,
  selectedCount,
  allSelected,
  maxShareMessages,
  exporting,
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
            全选
          </Checkbox>
          <span className="share-select-count">
            已选 {selectedCount} / {maxShareMessages}
          </span>
        </div>
        <div className="share-select-bar-right">
          <Button
            icon={<PictureOutlined />}
            disabled={selectedCount === 0}
            loading={exporting}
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
