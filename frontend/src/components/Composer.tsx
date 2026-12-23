import { CloseOutlined, PaperClipOutlined, SendOutlined, StopOutlined } from '@ant-design/icons';
import { Button, Image, Input, Select, Switch, Upload } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import type { KeyboardEvent } from 'react';
import { useEffect, useRef } from 'react';
import { AttachmentIcon } from '@/components/AttachmentIcon';
import { AttachmentPreviewGroup } from '@/components/AttachmentPreviewGroup';
import type { AiModel, MessageAttachment } from '@/types/chat';
import { isImageAttachment } from '@/utils/attachments';
import { toast } from '@/utils/toast';

const MAX_LENGTH = 4000;
const ACCEPT_TYPES =
  'image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.xlsx,.xls,.csv';

interface ComposerProps {
  value: string;
  disabled: boolean;
  isStreaming: boolean;
  uploading: boolean;
  attachments: MessageAttachment[];
  models: AiModel[];
  model: string;
  showModelSelect: boolean;
  thinking: boolean;
  focusKey?: string | null;
  onChange: (value: string) => void;
  onModelChange: (model: string) => void;
  onThinkingChange: (thinking: boolean) => void;
  onUpload: (file: File) => void;
  onRemoveAttachment: (id: string) => void;
  onPreviewAttachment: (attachment: MessageAttachment) => void;
  onSend: () => void;
  onStop: () => void;
}

export function Composer({
  value,
  disabled,
  isStreaming,
  uploading,
  attachments,
  models,
  model,
  showModelSelect,
  thinking,
  focusKey,
  onChange,
  onModelChange,
  onThinkingChange,
  onUpload,
  onRemoveAttachment,
  onPreviewAttachment,
  onSend,
  onStop,
}: ComposerProps) {
  const textareaRef = useRef<TextAreaRef>(null);
  const canSend =
    !disabled &&
    !isStreaming &&
    (value.trim().length > 0 || attachments.length > 0) &&
    value.length <= MAX_LENGTH;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isStreaming && event.key === 'Enter') {
      event.preventDefault();
      toast.warning('对话生成中，请稍后发送');
      return;
    }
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

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [focusKey]);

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
        {attachments.length > 0 && (
          <div className="composer-attachments">
            <AttachmentPreviewGroup>
              {attachments.map((attachment) =>
                isImageAttachment(attachment) ? (
                  <div className="composer-attachment" key={attachment.id}>
                    <Image
                      className="composer-attachment-image"
                      src={attachment.url}
                      alt={attachment.name}
                      preview={{ mask: '预览' }}
                    />
                    <button
                      type="button"
                      className="composer-attachment-remove"
                      aria-label={`移除 ${attachment.name}`}
                      onClick={() => onRemoveAttachment(attachment.id)}
                    >
                      <CloseOutlined />
                    </button>
                  </div>
                ) : (
                  <div className="composer-attachment is-document" key={attachment.id}>
                    <button
                      type="button"
                      className="composer-attachment-doc-link"
                      title={`预览 ${attachment.name}`}
                      onClick={() => onPreviewAttachment(attachment)}
                    >
                      <span className="attachment-file-icon">
                        <AttachmentIcon name={attachment.name} />
                      </span>
                      <span className="attachment-file-name">{attachment.name}</span>
                    </button>
                    <button
                      type="button"
                      className="composer-attachment-remove"
                      aria-label={`移除 ${attachment.name}`}
                      onClick={() => onRemoveAttachment(attachment.id)}
                    >
                      <CloseOutlined />
                    </button>
                  </div>
                ),
              )}
            </AttachmentPreviewGroup>
          </div>
        )}
        <Input.TextArea
          ref={textareaRef}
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
          <div className="composer-toolbar-left">
            <Upload
              accept={ACCEPT_TYPES}
              multiple={false}
              showUploadList={false}
              disabled={disabled || isStreaming || uploading || attachments.length >= 4}
              beforeUpload={(file) => {
                onUpload(file);
                return false;
              }}
            >
              <Button
                size="small"
                type="text"
                className="composer-upload-button"
                icon={<PaperClipOutlined />}
                loading={uploading}
                disabled={disabled || isStreaming || attachments.length >= 4}
                aria-label="上传图片或文档"
                title="上传图片或 PDF/Word/Excel/CSV（最多 4 个）"
              >
                图片/文件
              </Button>
            </Upload>
            {showModelSelect && (
              <Select
                size="small"
                className="composer-model-select"
                value={model || undefined}
                onChange={onModelChange}
                options={models.map((item) => ({ value: item.id, label: item.label }))}
                disabled={isStreaming}
                popupMatchSelectWidth={false}
                aria-label="选择模型"
              />
            )}
            {showModelSelect && (
              <label className="thinking-toggle">
                <Switch
                  size="small"
                  checked={thinking}
                  onChange={onThinkingChange}
                  disabled={isStreaming}
                  aria-label="深度思考"
                />
                <span>深度思考</span>
              </label>
            )}
          </div>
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
