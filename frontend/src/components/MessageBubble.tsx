import {
  BulbOutlined,
  CheckOutlined,
  CopyOutlined,
  DeleteOutlined,
  FlagOutlined,
  EllipsisOutlined ,
  MutedOutlined,
  ReloadOutlined,
  RightOutlined,
  ShareAltOutlined,
  SoundOutlined,
} from '@ant-design/icons';
import { Alert, Button, Dropdown, Image, Tag, Tooltip, type MenuProps } from 'antd';
import { isValidElement, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkGfm from 'remark-gfm';
import { assetUrl } from '@/api/client';
import { AttachmentIcon } from '@/components/AttachmentIcon';
import { AttachmentPreviewGroup } from '@/components/AttachmentPreviewGroup';
import { FeedbackButtons } from '@/components/feedback/FeedbackButtons';
import { GenerativeUi } from '@/components/GenerativeUi';
import { ReferenceCitation } from '@/components/rag/ReferenceCitation';
import { ReportModal } from '@/components/report/ReportModal';
import { isImageAttachment } from '@/utils/attachments';
import { rehypeStreamFade } from '@/utils/streamFade';
import type { Message, MessageAttachment, MessageSegment } from '@/types';
import { formatDuration } from '@/utils/chat';
import { BrandLogo } from '@/components/BrandLogo';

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
  /** 用户消息展示分段：full 合并渲染，attachments 仅附件，content 仅文字 */
  segment?: MessageSegment;
  /** 是否在气泡下方渲染时间与操作条（拆分时仅最后一段展示，避免重复） */
  showFooter?: boolean;
  /**
   * footer 形态：full 完整操作条；report-only 仅举报按钮（公开分享页）；
   * none 不渲染 footer 内容（配合 showFooter=false 的过渡用法）
   */
  footerMode?: 'full' | 'report-only' | 'none';
  /** 举报分类列表，分享页传精简列表 */
  reportCategories?: readonly string[];
  /** 点击非图片附件时在侧边预览；未传入时退化为原下载行为 */
  onPreviewAttachment?: (attachment: MessageAttachment) => void;
}

export const MessageBubble = memo(function MessageBubble({
  message,
  error,
  canRegenerate,
  onRetry,
  onRegenerate,
  onShare,
  onDelete,
  segment = 'full',
  showFooter = true,
  footerMode = 'full',
  reportCategories,
  onPreviewAttachment,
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

  /**
   * 思考过程面板的开合由 React 接管（原实现把 open 直接绑在 isStreaming 上：
   * 流式期间用户点击会被下一次重渲染顶回，生成结束又被强制收起）。
   * 规则：思考阶段默认展开、生成结束默认收起；用户手动切换后不再自动接管。
   * hooks 须位于用户消息早返回之前，状态推导在此内联。
   */
  const assistantStreaming = message.status === 'streaming' || message.status === 'pending';
  const hasReasoningPanel = message.reasoning !== undefined && message.reasoning !== null;
  const references = message.references ?? [];

  /** 消息级举报弹窗（AI 回答 / 用户消息共用） */
  const [reportOpen, setReportOpen] = useState(false);
  const reportModal = (
    <ReportModal
      open={reportOpen}
      onClose={() => setReportOpen(false)}
      targetType="MESSAGE"
      targetId={message.id}
      categories={reportCategories}
    />
  );

  /** 「更多」下拉：删除移入其中，举报对消息级开放 */
  const moreItems: MenuProps['items'] = [
    ...(onDelete && message.content && footerMode === 'full'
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
    if (key === 'report') setReportOpen(true);
  };

  /** 分享页等只读场景：footer 只保留一个举报入口 */
  const reportOnlyFooter = (
    <div className="message-footer report-only-footer">
      <div className="message-actions">
        <Button
          type="text"
          size="small"
          className="message-action"
          aria-label="举报这条消息"
          icon={<FlagOutlined />}
          onClick={() => setReportOpen(true)}
        >
          举报
        </Button>
      </div>
    </div>
  );
  const [reasoningOpen, setReasoningOpen] = useState(() => assistantStreaming && !message.content);
  const reasoningUserToggledRef = useRef(false);
  const reasoningDetailsRef = useRef<HTMLDetailsElement | null>(null);
  useEffect(() => {
    if (reasoningUserToggledRef.current) return;
    if (assistantStreaming && !message.content) setReasoningOpen(true);
    else if (!assistantStreaming) setReasoningOpen(false);
  }, [assistantStreaming, message.content]);
  // 面板挂载后同步原生 toggle 事件（React 设置 open 也会触发，值相同无副作用）
  useEffect(() => {
    if (!hasReasoningPanel) return;
    const details = reasoningDetailsRef.current;
    if (!details) return;
    const handleToggle = () => setReasoningOpen(details.open);
    details.addEventListener('toggle', handleToggle);
    return () => details.removeEventListener('toggle', handleToggle);
  }, [hasReasoningPanel]);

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
    const renderAttachments = segment === 'full' || segment === 'attachments';
    const renderContent = segment === 'full' || segment === 'content';
    const attachments = renderAttachments ? message.attachments : null;
    const showAttachments = Boolean(attachments && attachments.length > 0);
    const showContent = renderContent && Boolean(message.content);
    if (!showAttachments && !showContent) return null;
    return (
      <article className="user-message">
        <div className="user-message-main">
          <div className="user-bubble">
            {attachments && attachments.length > 0 && (
              <div className="user-attachments" style={{ marginBottom: showContent ? '12px' : 0 }}>
                <AttachmentPreviewGroup>
                  {attachments.map((attachment) =>
                    isImageAttachment(attachment) ? (
                      <div key={attachment.id} className="user-attachment">
                        <Image
                          key={attachment.id}
                          src={attachment.url}
                          alt={attachment.name}
                          preview={{ mask: "预览" }}
                        />
                      </div>
                    ) : onPreviewAttachment ? (
                      <button
                        key={attachment.id}
                        type="button"
                        className="user-attachment-doc"
                        title={`预览 ${attachment.name}`}
                        onClick={() => onPreviewAttachment(attachment)}
                      >
                        <span className="user-attachment-doc-icon">
                          <AttachmentIcon name={attachment.name} />
                        </span>
                        <span className="user-attachment-doc-name">{attachment.name}</span>
                      </button>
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
                </AttachmentPreviewGroup>
              </div>
            )}
            {showContent && <div className="user-message-content">
              <div className="user-message-content-wrap">
                <div className="user-message-content-wrap-text">{message.content}</div>
              </div>
            </div>}
          </div>
          {showFooter && footerMode === 'report-only' && reportOnlyFooter}
          {showFooter && footerMode === 'full' && (
            <div className="message-footer user-message-footer">
              <div className="message-metrics">
                <time>
                  {new Date(message.createdAt).toLocaleTimeString('zh-CN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}
                </time>
              </div>
              <div className="message-actions">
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
                {onShare && (
                  <Tooltip title="分享">
                    <Button
                      type="text"
                      size="small"
                      className="message-action"
                      aria-label="分享"
                      icon={<ShareAltOutlined />}
                      onClick={() => onShare(message)}
                    />
                  </Tooltip>
                )}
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
          )}
          {reportModal}
        </div>
      </article>
    );
  }

  const isStreaming = assistantStreaming;
  const isFailed = message.status === 'error' || message.status === 'failed';
  const isStopped = message.status === 'stopped' || message.status === 'cancelled';
  const showMetrics =
    message.model ||
    message.ttftMs !== undefined ||
    message.durationMs !== undefined ||
    message.reasoningMs !== undefined;

  // 失败且没有任何正文/推理内容时，不渲染空白的助手气泡，只保留错误提示与重试
  const hasVisibleContent = Boolean(message.content) || Boolean(message.reasoning);
  if (isFailed && !hasVisibleContent) {
    return (
      <article className="message-row assistant-message has-error is-error-only">
        <div className="assistant-body">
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
        </div>
      </article>
    );
  }

  return (
    <article className={`message-row assistant-message ${isFailed ? 'has-error' : ''}`}>
      <div className="assistant-avatar">
        <BrandLogo size={28} />
      </div>
      <div className="assistant-body">
        <div className="assistant-heading">
          <strong>掌柜</strong>
          {message.model && <Tag className="model-tag">{message.model}</Tag>}
          {isStreaming && <span className="status-text">正在生成</span>}
          {isStopped && <span className="stopped-label">已停止</span>}
        </div>

        {hasReasoningPanel && (
          <details
            ref={reasoningDetailsRef}
            className="reasoning-panel"
            open={reasoningOpen}
          >
            <summary
              onClick={() => {
                reasoningUserToggledRef.current = true;
              }}
            >
              <BulbOutlined />
              <em>
                {isStreaming
                  ? '正在思考'
                  : message.reasoningMs !== undefined && message.reasoningMs !== null
                    ? `已思考 ${formatDuration(message.reasoningMs)}`
                    : '已完成'}
              </em>
              <RightOutlined className="reasoning-arrow" />
            </summary>
            <div className="reasoning-content">{message.reasoning || '正在分析问题…'}</div>
          </details>
        )}

        {references.length > 0 && (
          <div className="rag-references" aria-label="参考来源">
            <span className="rag-references-label">参考来源</span>
            {references.map((reference, index) => (
              <ReferenceCitation
                key={`${reference.documentId}-${reference.chunkIndex}-${index}`}
                reference={reference}
              />
            ))}
          </div>
        )}

        <div className="assistant-content">
          {message.content ? (
            <div className="markdown-body">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkCjkFriendly]}
                rehypePlugins={
                  isStreaming ? [rehypeHighlight, rehypeStreamFade] : [rehypeHighlight]
                }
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

        {showFooter && footerMode === 'report-only' && reportOnlyFooter}

        {showFooter &&
          footerMode === 'full' &&
          (showMetrics || Boolean(message.content)) &&
          !isStreaming &&
          !isFailed && (
          <div className="message-footer">
            {/* <div className="message-metrics">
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
            </div> */}
            <div className="message-actions">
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
              {Boolean(message.content) && <FeedbackButtons messageId={message.id} />}
              {onShare && message.content && (
                <Tooltip title="分享">
                  <Button
                    type="text"
                    size="small"
                    className="message-action"
                    aria-label="分享"
                    icon={<ShareAltOutlined />}
                    onClick={() => onShare(message)}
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
                    icon={<ReloadOutlined />}
                    onClick={() => onRegenerate(message)}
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
                  icon={<EllipsisOutlined  />}
                />
              </Dropdown>
            </div>
            <div className="message-metrics" style={{paddingLeft: "4px"}}>
              <time>
                {new Date(message.createdAt).toLocaleTimeString('zh-CN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })}
              </time>
            </div>
          </div>
        )}
        {reportModal}
      </div>
    </article>
  );
});
