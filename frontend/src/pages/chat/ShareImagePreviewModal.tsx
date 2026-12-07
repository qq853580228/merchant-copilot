import { CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import { Button, Modal } from 'antd';

interface ShareImagePreviewModalProps {
  open: boolean;
  imageUrl: string | null;
  onClose: () => void;
  onCopy: () => void;
  onDownload: () => void;
}

export function ShareImagePreviewModal({
  open,
  imageUrl,
  onClose,
  onCopy,
  onDownload,
}: ShareImagePreviewModalProps) {
  return (
    <Modal
      title="分享图片预览"
      open={open}
      width={720}
      onCancel={onClose}
      footer={[
        <Button key="copy" type="primary" icon={<CopyOutlined />} onClick={onCopy}>
          复制图片
        </Button>,
        <Button key="download" icon={<DownloadOutlined />} onClick={onDownload}>
          下载图片
        </Button>,
      ]}
    >
      <div className="share-image-preview">
        {imageUrl && <img src={imageUrl} alt="会话分享图片预览" />}
      </div>
    </Modal>
  );
}
