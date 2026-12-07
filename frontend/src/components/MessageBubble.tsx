import {
  BulbOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  MutedOutlined,
  ReloadOutlined,
  RetweetOutlined,
  ShareAltOutlined,
  SoundOutlined,
  ThunderboltFilled,
} from '@ant-design/icons';
import { Alert, Button, Tag, Tooltip } from 'antd';
import { isValidElement, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkGfm from 'remark-gfm';
import { assetUrl } from '@/api/client';
import { AttachmentIcon } from '@/components/AttachmentIcon';
import { GenerativeUi } from '@/components/GenerativeUi';
import { isImageAttachment } from '@/utils/attachments';
import type { Message } from '@/types';
import { formatDuration } from '@/utils/chat';

interface MessageError {
  message: string;
  retryable: boolean;
}

function collectText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return collectText(node.props.children);
  return '';
}

/** 复制到剪贴板：优先 Clipboard API，非安全上下文降级到 textarea */
async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

/** 朗读前去掉 Markdown 标记与代码块，避免念出符号 */
function toSpeechText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' 代码块 ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 读取语言标记为 ui 的 fenced code 内容，用于生成式 UI 渲染 */
function readUiBlock(children: ReactNode): string | null {
  const child = Array.isArray(children) ? children[0] : children;
  if (!isValidElement<{ className?: string; children?: ReactNode }>(child)) return null;
  const className = child.props.className ?? '';
  if (!/(^|\s)language-ui(\s|$)/.test(className)) return null;
  return collectText(child.props.children);
}

interface MessageBubbleProps {
  message: Message;
  error?: MessageError;
  canRegenerate: boolean;
  onRetry: (message: Message) => void;
  onRegenerate: (message: Message) => void;
  onShare?: (message: Message) => void;
  onDelete?: (message: Message) => void;
}

export const MessageBubble = memo(function MessageBubble({
  message,
  error,
  canRegenerate,
  onRetry,
  onRegenerate,
  onShare,
  onDelete,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      // 只取消由当前气泡发起的朗读
      if (utteranceRef.current) window.speechSynthesis.cancel();
    },
    [],
  );

  async function handleCopy() {
    if (!message.content) return;
    try {
      await copyText(message.content);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  function handleSpeak() {
    if (!speechSupported) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      utteranceRef.current = null;
      setSpeaking(false);
      return;
    }
    const text = toSpeechText(message.content);
    if (!text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.onend = () => {
      utteranceRef.current = null;
      setSpeaking(false);
    };
    utterance.onerror = () => {
      utteranceRef.current = null;
      setSpeaking(false);
    };
    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  if (message.role === 'user') {
    return (
      <article className="message-row user-message">
        <div className="user-bubble">
          {message.attachments && message.attachments.length > 0 && (
            <div className="user-attachments">
              {message.attachments.map((attachment) =>
                isImageAttachment(attachment) ? (
                  <a
                    key={attachment.id}
                    className="user-attachment"
                    href={assetUrl(attachment.url)}
                    target="_blank"
                    rel="noreferrer"
                    title={attachment.name}
                  >
                    <img src={assetUrl(attachment.url)} alt={attachment.name} loading="lazy" />
                  </a>
                ) : (
                  <a
                    key={attachment.id}
                    className="user-attachment-doc"
                    href={assetUrl(attachment.url)}
                    target="_blank"
                    rel="noreferrer"
                    download={attachment.name}
                    title={attachment.name}
                  >
                    <span className="user-attachment-doc-icon">
                      <AttachmentIcon name={attachment.name} />
                    </span>
                    <span className="user-attachment-doc-name">{attachment.name}</span>
                  </a>
                ),
              )}
            </div>
          )}
          <div className="user-message-content">{message.content}</div>
          <div className="user-bubble-meta">
            <time>
              {new Date(message.createdAt).toLocaleTimeString('zh-CN', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
            </time>
            {onShare && (
              <Tooltip title="分享这条对话">
                <button
                  type="button"
                  className="user-share-button"
                  aria-label="分享这条对话"
                  onClick={() => onShare(message)}
                >
                  <ShareAltOutlined />
                </button>
              </Tooltip>
            )}
            {onDelete && (
              <Tooltip title="删除这条对话">
                <button
                  type="button"
                  className="user-share-button"
                  aria-label="删除这条对话"
                  onClick={() => onDelete(message)}
                >
                  <DeleteOutlined />
                </button>
              </Tooltip>
            )}
          </div>
        </div>
      </article>
    );
  }

  const isStreaming = message.status === 'streaming' || message.status === 'pending';
  const isFailed = message.status === 'error' || message.status === 'failed';
  const isStopped = message.status === 'stopped' || message.status === 'cancelled';
  const showMetrics =
    message.model ||
    message.ttftMs !== undefined ||
    message.durationMs !== undefined ||
    message.reasoningMs !== undefined;

  return (
    <article className={`message-row assistant-message ${isFailed ? 'has-error' : ''}`}>
      <div className="assistant-avatar" aria-hidden="true">
        <ThunderboltFilled />
      </div>
      <div className="assistant-body">
        <div className="assistant-heading">
          <strong>店策 Copilot</strong>
          {message.model && <Tag className="model-tag">{message.model}</Tag>}
          {isStreaming && <span className="status-text">正在生成</span>}
          {isStopped && <span className="stopped-label">已停止</span>}
        </div>

        {message.reasoning !== undefined && message.reasoning !== null && (
          <details className="reasoning-panel" open={isStreaming}>
            <summary>
              <BulbOutlined />
              <span>思考过程</span>
              <em>
                {isStreaming
                  ? '推理中…'
                  : message.reasoningMs !== undefined && message.reasoningMs !== null
                    ? `已思考 ${formatDuration(message.reasoningMs)}`
                    : '已完成'}
              </em>
            </summary>
            <div className="reasoning-content">{message.reasoning || '正在分析问题…'}</div>
          </details>
        )}

        <div className="assistant-content">
          {message.content ? (
            <div className="markdown-body">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkCjkFriendly]}
                rehypePlugins={[rehypeHighlight]}
                components={{
                  a: ({ href, children }) => (
                    <a href={href} target="_blank" rel="noreferrer">
                      {children}
                    </a>
                  ),
                  table: ({ children }) => (
                    <div className="markdown-table-wrap">
                      <table>{children}</table>
                    </div>
                  ),
                  pre: ({ children }) => {
                    const uiSource = readUiBlock(children);
                    if (uiSource !== null) {
                      return <GenerativeUi source={uiSource} streaming={isStreaming} />;
                    }
                    return <pre>{children}</pre>;
                  },
                }}
              >
                {message.content}
              </ReactMarkdown>
            </div>
          ) : (
            isStreaming && (
              <div className="thinking-state" aria-label="助手正在思考">
                <span />
                <span />
                <span />
                <em>正在梳理经营思路</em>
              </div>
            )
          )}
          {isStreaming && message.content && <span className="stream-cursor" aria-hidden="true" />}
        </div>

        {isFailed && (
          <Alert
            className="message-error"
            type="error"
            showIcon
            message={error?.message || '这次回答没有完成，请重试。'}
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
        )}

        {(showMetrics || Boolean(message.content)) && !isStreaming && !isFailed && (
          <div className="message-footer">
            <div className="message-metrics">
              {message.reasoningMs !== undefined &&
                message.reasoningMs !== null &&
                !message.reasoning && (
                  <span title="思考耗时">
                    <BulbOutlined /> 思考 {formatDuration(message.reasoningMs)}
                  </span>
                )}
              {message.ttftMs !== undefined && message.ttftMs !== null && (
                <span title="首个 token 返回时间">TTFT {formatDuration(message.ttftMs)}</span>
              )}
              {message.durationMs !== undefined && message.durationMs !== null && (
                <span>
                  <ClockCircleOutlined /> 耗时 {formatDuration(message.durationMs)}
                </span>
              )}
            </div>
            <div className="message-actions">
              {onShare && message.content && (
                <Tooltip title="分享这条对话">
                  <Button
                    type="text"
                    size="small"
                    className="message-action"
                    aria-label="分享这条对话"
                    icon={<ShareAltOutlined />}
                    onClick={() => onShare(message)}
                  />
                </Tooltip>
              )}
              {message.content && (
                <Tooltip title={copied ? '已复制' : '复制'}>
                  <Button
                    type="text"
                    size="small"
                    className="message-action"
                    aria-label={copied ? '已复制' : '复制'}
                    icon={copied ? <CheckOutlined /> : <CopyOutlined />}
                    onClick={() => void handleCopy()}
                  />
                </Tooltip>
              )}
              {message.content && speechSupported && (
                <Tooltip title={speaking ? '停止朗读' : '朗读'}>
                  <Button
                    type="text"
                    size="small"
                    className="message-action"
                    aria-label={speaking ? '停止朗读' : '朗读'}
                    icon={speaking ? <MutedOutlined /> : <SoundOutlined />}
                    onClick={handleSpeak}
                  />
                </Tooltip>
              )}
              {canRegenerate && (
                <Tooltip title="重新生成">
                  <Button
                    type="text"
                    size="small"
                    className="message-action"
                    aria-label="重新生成"
                    icon={<RetweetOutlined />}
                    onClick={() => onRegenerate(message)}
                  />
                </Tooltip>
              )}
              {onDelete && message.content && (
                <Tooltip title="删除这条对话">
                  <Button
                    type="text"
                    size="small"
                    className="message-action"
                    aria-label="删除这条对话"
                    icon={<DeleteOutlined />}
                    onClick={() => onDelete(message)}
                  />
                </Tooltip>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
});
