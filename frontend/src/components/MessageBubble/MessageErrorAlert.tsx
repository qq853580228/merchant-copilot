import { ReloadOutlined } from '@ant-design/icons';
import { Alert, Button } from 'antd';
import type { Message } from '@/types';

export interface MessageError {
  message: string;
  retryable: boolean;
}

interface MessageErrorAlertProps {
  message: Message;
  error?: MessageError;
  onRetry: (message: Message) => void;
}

/** 消息失败提示（错误-only 气泡与正文内失败态两处共用同一实现） */
export function MessageErrorAlert({ message, error, onRetry }: MessageErrorAlertProps) {
  return (
    <Alert
      className="message-error"
      type="error"
      showIcon
      message={error?.message || message.errorMessage || '这次回答没有完成，请重试。'}
      action={
        error?.retryable !== false && (
          <Button
            size="small"
            danger
            icon={<ReloadOutlined />}
            onClick={() => onRetry(message)}
          >
            重试
          </Button>
        )
      }
    />
  );
}
