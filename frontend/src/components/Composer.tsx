import { SendOutlined, StopOutlined } from '@ant-design/icons';
import { Button, Input } from 'antd';
import type { KeyboardEvent } from 'react';

const MAX_LENGTH = 4000;

interface ComposerProps {
  value: string;
  disabled: boolean;
  isStreaming: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
}

export function Composer({
  value,
  disabled,
  isStreaming,
  onChange,
  onSend,
  onStop,
}: ComposerProps) {
  const canSend =
    !disabled && !isStreaming && value.trim().length > 0 && value.length <= MAX_LENGTH;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      !event.repeat
    ) {
      event.preventDefault();
      if (canSend) onSend();
    }
  };

  return (
    <div className="composer-area">
      <div className="composer-shell">
        {isStreaming && (
          <div className="generating-bar">
            <span className="generating-indicator">
              <span />
              正在生成回答
            </span>
            <Button size="small" icon={<StopOutlined />} onClick={onStop}>
              停止生成
            </Button>
          </div>
        )}
        <Input.TextArea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className="composer-input"
          placeholder="输入经营问题，例如：最近转化率下降，我该先检查什么？"
          autoSize={{ minRows: 1, maxRows: 6 }}
          maxLength={MAX_LENGTH}
          autoFocus
          aria-label="输入经营问题"
        />
        <div className="composer-toolbar">
          <span className="keyboard-hint">
            <kbd>Enter</kbd> 发送 <span className="hint-divider">·</span> <kbd>Shift</kbd> +{' '}
            <kbd>Enter</kbd> 换行
          </span>
          <div className="composer-actions">
            <span className={`character-count ${value.length >= MAX_LENGTH ? 'is-limit' : ''}`}>
              {value.length} / {MAX_LENGTH}
            </span>
            <Button
              type="primary"
              icon={<SendOutlined />}
              disabled={!canSend}
              onClick={onSend}
              aria-label="发送消息"
            >
              发送
            </Button>
          </div>
        </div>
      </div>
      <div className="composer-disclaimer">AI 可能会出错，重要经营决策请结合店铺数据核实</div>
    </div>
  );
}
