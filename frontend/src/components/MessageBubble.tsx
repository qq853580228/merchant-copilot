import {
  ClockCircleOutlined,
  ReloadOutlined,
  RetweetOutlined,
  ThunderboltFilled,
} from '@ant-design/icons';
import { Alert, Button, Tag } from 'antd';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import type { Message } from '@/types';
import { formatDuration } from '@/utils/chat';

interface MessageError {
  message: string;
  retryable: boolean;
}

interface MessageBubbleProps {
  message: Message;
  error?: MessageError;
  canRegenerate: boolean;
  onRetry: (message: Message) => void;
  onRegenerate: (message: Message) => void;
}

export function MessageBubble({
  message,
  error,
  canRegenerate,
  onRetry,
  onRegenerate,
}: MessageBubbleProps) {
  if (message.role === 'user') {
    return (
      <article className="message-row user-message">
        <div className="user-bubble">
          <div className="user-message-content">{message.content}</div>
          <time>
            {new Date(message.createdAt).toLocaleTimeString('zh-CN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })}
          </time>
        </div>
      </article>
    );
  }

  const isStreaming = message.status === 'streaming' || message.status === 'pending';
  const isFailed = message.status === 'error' || message.status === 'failed';
  const isStopped = message.status === 'stopped' || message.status === 'cancelled';
  const showMetrics =
    message.model || message.ttftMs !== undefined || message.durationMs !== undefined;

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

        <div className="assistant-content">
          {message.content ? (
            <div className="markdown-body">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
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

        {(showMetrics || canRegenerate) && !isStreaming && !isFailed && (
          <div className="message-footer">
            <div className="message-metrics">
              {message.ttftMs !== undefined && message.ttftMs !== null && (
                <span title="首个 token 返回时间">TTFT {formatDuration(message.ttftMs)}</span>
              )}
              {message.durationMs !== undefined && message.durationMs !== null && (
                <span>
                  <ClockCircleOutlined /> 耗时 {formatDuration(message.durationMs)}
                </span>
              )}
            </div>
            {canRegenerate && (
              <Button
                type="text"
                size="small"
                className="regenerate-button"
                icon={<RetweetOutlined />}
                onClick={() => onRegenerate(message)}
              >
                重新生成
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
