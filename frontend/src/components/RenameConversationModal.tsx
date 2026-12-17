import { Input, Modal } from 'antd';
import { useEffect, useState } from 'react';

interface RenameConversationModalProps {
  open: boolean;
  /** 打开时回填的当前标题 */
  initialTitle: string;
  /** 保存（已 trim，非空校验通过后调用）；返回 true 表示成功，成功才关闭弹窗 */
  onSubmit: (title: string) => Promise<boolean>;
  onClose: () => void;
}

/** 重命名会话弹窗：标题最多 30 字，允许空格但不允许纯空格 */
export function RenameConversationModal({
  open,
  initialTitle,
  onSubmit,
  onClose,
}: RenameConversationModalProps) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setValue(initialTitle);
  }, [open, initialTitle]);

  const canSubmit = value.trim().length > 0;

  async function handleOk() {
    if (!canSubmit || saving) return;
    setSaving(true);
    const saved = await onSubmit(value.trim());
    setSaving(false);
    if (saved) onClose();
  }

  return (
    <Modal
      title="重命名会话"
      open={open}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      okButtonProps={{ disabled: !canSubmit }}
      onOk={() => void handleOk()}
      onCancel={onClose}
      destroyOnClose
    >
      <Input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onPressEnter={() => void handleOk()}
        maxLength={30}
        showCount
        autoFocus
        placeholder="输入会话标题"
      />
    </Modal>
  );
}
