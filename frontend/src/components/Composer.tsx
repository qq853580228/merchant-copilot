import {
  CloseOutlined,
  RightOutlined ,
  PaperClipOutlined,
  SendOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { Button, Dropdown, Image, Input, Select, Upload } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { useEffect, useRef } from 'react';
import { AttachmentIcon } from '@/components/AttachmentIcon';
import { AttachmentPreviewGroup } from '@/components/AttachmentPreviewGroup';
import type { AiModel, MessageAttachment } from '@/types/chat';
import { isImageAttachment } from '@/utils/attachments';
import { isMobileViewport } from '@/utils/isMobileViewport';
import { toast } from '@/utils/toast';

const MAX_LENGTH = 4000;
const ACCEPT_TYPES =
  'image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.xlsx,.xls,.csv';
/** 移动端交给系统选择器，「拍照 / 照片图库 / 文件」由浏览器原生弹出 */
const MOBILE_ACCEPT_TYPES = 'image/*,.pdf,.docx,.xlsx,.xls,.csv';

interface ComposerProps {
  value: string;
  disabled: boolean;
  isStreaming: boolean;
  /** 停止接口已发出但未落定：输入框与按钮全部禁用，避免停止未完成时又发起新一轮生成 */
  stopping?: boolean;
  uploading: boolean;
  attachments: MessageAttachment[];
  models: AiModel[];
  model: string;
  showModelSelect: boolean;
  /** 当前模型是否支持思考模式（快速/专家切换） */
  showReasoning: boolean;
  /** 当前模型是否允许上传附件 */
  allowUpload: boolean;
  thinking: boolean;
  focusKey?: string | null;
  /** 移动端侧边栏抽屉展开期间延迟聚焦，避免关闭动画归还焦点把键盘顶掉 */
  deferFocus?: boolean;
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
  stopping = false,
  uploading,
  attachments,
  models,
  model,
  showModelSelect,
  showReasoning,
  allowUpload,
  thinking,
  focusKey,
  deferFocus,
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
  const mobilePickerRef = useRef<HTMLInputElement>(null);
  const canSend =
    !disabled &&
    !isStreaming &&
    !stopping &&
    (value.trim().length > 0 || attachments.length > 0) &&
    value.length <= MAX_LENGTH;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((isStreaming || stopping) && event.key === 'Enter') {
      event.preventDefault();
      toast.warning(stopping ? '正在停止生成，请稍候' : '对话生成中，请稍后发送');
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

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length === 0) return;
    // 粘贴的是文件时阻止默认行为，避免向输入框插入文件名文本
    event.preventDefault();
    if (!allowUpload) {
      toast.warning('当前模型不支持上传附件');
      return;
    }
    if (disabled || isStreaming || stopping) {
      toast.warning('对话生成中，请稍后上传');
      return;
    }
    onUpload(files[0]);
    if (files.length > 1) toast.warning('一次只能粘贴 1 个附件');
  };

  useEffect(() => {
    // 移动端仅新建会话（focusKey 为空）聚焦，进入详情不弹键盘；PC 保持聚焦
    if (focusKey && isMobileViewport()) return;
    if (deferFocus) return;
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [focusKey, deferFocus]);

  return (
    <div className="composer-area">
      <div className="composer-shell">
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
          onPaste={handlePaste}
          disabled={stopping}
          className="composer-input"
          placeholder="输入经营问题，例如：最近转化率下降，我该先检查什么？"
          autoSize={{ minRows: 1, maxRows: 6 }}
          maxLength={MAX_LENGTH}
          aria-label="输入经营问题"
        />
        <div className="composer-toolbar">
          <div className="composer-toolbar-left">
            {allowUpload && (
              <>
                {isMobileViewport() ? (
                  <>
                    <Button
                      size="small"
                      type="text"
                      className="composer-upload-button"
                      icon={<PaperClipOutlined />}
                      loading={uploading}
                      disabled={disabled || isStreaming || stopping || attachments.length >= 4}
                      aria-label="上传图片或文档"
                      title="上传图片或 PDF/Word/Excel/CSV（最多 4 个）"
                      onClick={() => mobilePickerRef.current?.click()}
                    />
                    <input
                      ref={mobilePickerRef}
                      type="file"
                      hidden
                      accept={MOBILE_ACCEPT_TYPES}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) onUpload(file);
                        event.target.value = '';
                      }}
                    />
                  </>
                ) : (
                  <Upload
                    accept={ACCEPT_TYPES}
                    multiple={false}
                    showUploadList={false}
                    disabled={
                      disabled || isStreaming || stopping || uploading || attachments.length >= 4
                    }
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
                      disabled={disabled || isStreaming || stopping || attachments.length >= 4}
                      aria-label="上传图片或文档"
                      title="上传图片或 PDF/Word/Excel/CSV（最多 4 个）"
                    />
                  </Upload>
                )}
              </>
            )}
            {showModelSelect && (
              <Select
                size="small"
                className="composer-model-select"
                value={model || undefined}
                onChange={onModelChange}
                options={models.map((item) => ({ value: item.id, label: item.label }))}
                disabled={isStreaming || stopping}
                popupMatchSelectWidth={false}
                aria-label="选择模型"
              />
            )}
            {showModelSelect && showReasoning && (
              <Dropdown
                trigger={['click']}
                placement="top"
                disabled={isStreaming || stopping}
                menu={{
                  selectable: true,
                  selectedKeys: [thinking ? 'expert' : 'fast'],
                  items: [
                    { key: 'fast', label: '快速' },
                    { key: 'expert', label: '专家' },
                  ],
                  onClick: ({ key }) => onThinkingChange(key === 'expert'),
                }}
              >
                <Button
                  size="small"
                  type="text"
                  className="composer-mode-trigger"
                  disabled={isStreaming || stopping}
                  aria-label={`回答模式：${thinking ? '专家' : '快速'}，点击切换`}
                >
                  {thinking ? '专家' : '快速'}
                  <RightOutlined  />
                </Button>
              </Dropdown>
            )}
          </div>
          <div className="composer-actions">
            <span className={`character-count ${value.length >= MAX_LENGTH ? 'is-limit' : ''}`}>
              {value.length} / {MAX_LENGTH}
            </span>
            {isStreaming ? (
              <Button
                type="primary"
                danger
                icon={<StopOutlined />}
                onClick={onStop}
                aria-label="停止生成"
              >
                停止
              </Button>
            ) : stopping ? (
              <Button type="primary" loading aria-label="正在停止生成">
                停止中
              </Button>
            ) : (
              <Button
                type="primary"
                icon={<SendOutlined />}
                disabled={!canSend}
                onClick={onSend}
                aria-label="发送消息"
              >
                发送
              </Button>
            )}
          </div>
        </div>
      </div>
      <div className="composer-disclaimer">AI 可能会出错，重要经营决策请结合店铺数据核实</div>
    </div>
  );
}
