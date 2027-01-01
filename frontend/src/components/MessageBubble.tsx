import { BulbOutlined, RightOutlined } from '@ant-design/icons';
import { Tag } from 'antd';
import { memo, useEffect, useRef, useState } from 'react';
import { AssistantContent } from '@/components/MessageBubble/AssistantContent';
import { FooterActions, ReportOnlyFooter } from '@/components/MessageBubble/FooterActions';
import { MessageErrorAlert, type MessageError } from '@/components/MessageBubble/MessageErrorAlert';
import { copyText, toSpeechText } from '@/components/MessageBubble/helpers';
import { UserBubble } from '@/components/MessageBubble/UserBubble';
import { ReferenceCitation } from '@/components/rag/ReferenceCitation';
import { ReportModal } from '@/components/report/ReportModal';
import { ToolCallTrace, type ToolCallEntry } from '@/pages/chat/ToolCallTrace';
import type { Message, MessageAttachment, MessageSegment } from '@/types';
import { formatDuration } from '@/utils/chat';
import { BrandLogo } from '@/components/BrandLogo';
import { Markdown } from '@/components/Markdown';
import { APP_NAME } from '@/constants/app';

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
  /** 本条助手消息的工具调用轨迹；未传入时不渲染轨迹条 */
  toolEntries?: ToolCallEntry[];
  /** 流式 store 的推理静默阶段；非流式行不传（思考态隐藏/占位显示据此判定） */
  streamPhase?: 'thinking' | 'waiting-body' | 'answering' | null;
  /** 流式 store 的 reasoning 在途标记；answering 期间据此区分正文输出与第二轮思考追加 */
  streamReasoningActive?: boolean;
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
  toolEntries,
  streamPhase = null,
  streamReasoningActive = false,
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
   * 规则：正文首字到达即收起，生成结束兜底收起；reasoning_end 不折叠（避免工具轮重开闪烁），
   * 用户手动切换后不再自动接管。
   * hooks 须位于用户消息早返回之前，状态推导在此内联。
   */
  const assistantStreaming = message.status === 'streaming' || message.status === 'pending';
  // 「正文已到」按可见字符判定：模型常先吐 "\n\n" 之类的空白增量，若按真值判断会误认为
  // 正文已出——思考面板被卸载/折叠、正文卡又被 AssistantContent 的 trim 拦掉，
  // 页面就只剩空壳气泡，多轮思考/工具期间没有任何加载交互
  const hasBody = Boolean(message.content?.trim());
  // 正文未到的流式窗口（含尚未收到首个推理增量）也展示面板，作为发送后的加载交互；
  // 空串是专家模式的占位、并非真实思考内容，停止后不能据此继续挂载（否则先闪一帧「已完成」再消失）
  const hasReasoningPanel =
    Boolean(message.reasoning) || (assistantStreaming && !hasBody);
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
  const handleReport = () => setReportOpen(true);

  const [reasoningOpen, setReasoningOpen] = useState(
    () => assistantStreaming && !hasBody,
  );
  const reasoningUserToggledRef = useRef(false);
  const reasoningDetailsRef = useRef<HTMLDetailsElement | null>(null);
  useEffect(() => {
    if (reasoningUserToggledRef.current) return;
    if (!assistantStreaming) {
      setReasoningOpen(false);
    } else if (hasBody) {
      setReasoningOpen(false);
    } else if (streamPhase === 'thinking') {
      // 工具轮后的第二轮思考：正文仍是空白增量（未真正成文），面板重新展开继续追加
      setReasoningOpen(true);
    }
  }, [assistantStreaming, hasBody, streamPhase]);
  // 面板挂载后同步原生 toggle 事件（React 设置 open 也会触发，值相同无副作用）
  useEffect(() => {
    if (!hasReasoningPanel) return;
    const details = reasoningDetailsRef.current;
    if (!details) return;
    const handleToggle = () => setReasoningOpen(details.open);
    details.addEventListener('toggle', handleToggle);
    return () => details.removeEventListener('toggle', handleToggle);
  }, [hasReasoningPanel]);

  /** 参考来源开合：流式开始默认展开、正文首字到达即收起，用户手动切换后不再接管 */
  const [referencesOpen, setReferencesOpen] = useState(() => assistantStreaming && !hasBody);
  const referencesUserToggledRef = useRef(false);
  const referencesDetailsRef = useRef<HTMLDetailsElement | null>(null);
  useEffect(() => {
    if (referencesUserToggledRef.current) return;
    setReferencesOpen(assistantStreaming && !hasBody);
  }, [assistantStreaming, hasBody]);
  useEffect(() => {
    if (references.length === 0) return;
    const details = referencesDetailsRef.current;
    if (!details) return;
    const handleToggle = () => setReferencesOpen(details.open);
    details.addEventListener('toggle', handleToggle);
    return () => details.removeEventListener('toggle', handleToggle);
  }, [references.length]);

  /** 重新生成复用同一消息 id（组件不重挂载）：新流开始时清除上一世的用户接管标记，开合回默认展开 */
  const prevAssistantStreamingRef = useRef(assistantStreaming);
  useEffect(() => {
    const started = !prevAssistantStreamingRef.current && assistantStreaming;
    prevAssistantStreamingRef.current = assistantStreaming;
    if (!started) return;
    reasoningUserToggledRef.current = false;
    referencesUserToggledRef.current = false;
    setReasoningOpen(true);
    setReferencesOpen(true);
  }, [assistantStreaming]);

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
      <UserBubble
        message={message}
        segment={segment}
        showFooter={showFooter}
        footerMode={footerMode}
        copied={copied}
        onCopy={() => void handleCopy()}
        onShare={onShare}
        onDelete={onDelete}
        onPreviewAttachment={onPreviewAttachment}
        reportOnlyFooter={<ReportOnlyFooter onReport={handleReport} />}
        reportModal={reportModal}
      />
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

  // 失败且没有任何可见正文/推理内容时，不渲染空白的助手气泡，只保留错误提示与重试
  const hasVisibleContent = hasBody || Boolean(message.reasoning);
  if (isFailed && !hasVisibleContent) {
    return (
      <article className="message-row assistant-message has-error is-error-only">
        <div className="assistant-body">
          <MessageErrorAlert message={message} error={error} onRetry={onRetry} />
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
          <strong>{APP_NAME}</strong>
          {message.model && <Tag className="model-tag">{message.model}</Tag>}
          {isStreaming && <span className="status-text">正在生成</span>}
          {isStopped && <span className="stopped-label">已停止</span>}
        </div>

        <div className="assistant-main">
          {toolEntries && <ToolCallTrace entries={toolEntries} />}

          {references.length > 0 && (
            <details
              ref={referencesDetailsRef}
              className="rag-references"
              open={referencesOpen}
              aria-label="参考来源"
            >
              <summary
                onClick={() => {
                  referencesUserToggledRef.current = true;
                }}
              >
                <span className="rag-references-label">参考来源</span>
                <RightOutlined className="rag-references-arrow" />
              </summary>
              {references.map((reference, index) => (
                <ReferenceCitation
                  key={`${reference.documentId}-${reference.chunkIndex}-${index}`}
                  reference={reference}
                  isLastItem={index === references.length - 1}
                />
              ))}
            </details>
          )}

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
                <em
                  className={
                    isStreaming &&
                    streamPhase !== 'waiting-body' &&
                    (streamPhase !== 'answering' || streamReasoningActive)
                      ? 'thinking-sweep'
                      : undefined
                  }
                >
                  {isStreaming
                    ? streamPhase === 'answering' && !streamReasoningActive
                      ? '已完成'
                      : message.reasoning
                        ? '正在思考'
                        : '正在分析'
                    : message.reasoningMs !== undefined && message.reasoningMs !== null
                      ? `已思考 ${formatDuration(message.reasoningMs)}`
                      : '已完成'}
                </em>
                <RightOutlined className="reasoning-arrow" />
              </summary>
              <div className="reasoning-content">
                {message.reasoning ?
                  <Markdown>{message.reasoning}</Markdown>
                  : '正在分析问题…'}
              </div>
            </details>
          )}

          <AssistantContent content={message.content} isStreaming={isStreaming} />

          {isFailed && <MessageErrorAlert message={message} error={error} onRetry={onRetry} />}

          {showFooter && footerMode === 'report-only' && (
            <ReportOnlyFooter onReport={handleReport} />
          )}

          {showFooter &&
            footerMode === 'full' &&
            (showMetrics || hasBody) &&
            !isFailed && (
              <FooterActions
                variant="assistant"
                message={message}
                copied={copied}
                onCopy={() => void handleCopy()}
                speaking={speaking}
                speechSupported={speechSupported}
                onSpeak={handleSpeak}
                onShare={onShare}
                onDelete={onDelete}
                canRegenerate={canRegenerate}
                onRegenerate={onRegenerate}
                onReport={handleReport}
                copyOnly={isStreaming}
              />
            )}
          {reportModal}
        </div>
      </div>
    </article>
  );
});
