import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkGfm from 'remark-gfm';
import { GenerativeUi } from '@/components/GenerativeUi';
import { readUiBlock } from '@/components/MessageBubble/helpers';
import { rehypeStreamFade } from '@/utils/streamFade';

interface AssistantContentProps {
  content: string;
  isStreaming: boolean;
  /** 思考结束、正文未到的流光占位；正文与占位皆无时整卡不渲染 */
  placeholder?: boolean;
  /** 思考已结束的正文加载态（true 显示「正在生成回答」，否则为思考态文案） */
  loading?: boolean;
}

const remarkPlugins = [remarkGfm, remarkCjkFriendly];
const rehypePluginsNormal = [rehypeHighlight];

/** 助手正文：Markdown 渲染（ui 代码块 → 生成式 UI）与流式思考态 */
export function AssistantContent({
  content,
  isStreaming,
  placeholder = false,
  loading = false,
}: AssistantContentProps) {
  const rehypePlugins = isStreaming
    ? [rehypeHighlight, rehypeStreamFade]
    : rehypePluginsNormal;
  // 思考期间（无正文、无占位）整卡不渲染，避免出现空白白色卡片
  if (!content && !placeholder) return null;
  return (
    <div className="assistant-content">
      {content ? (
        <div className="markdown-body">
          <ReactMarkdown
            remarkPlugins={remarkPlugins}
            rehypePlugins={rehypePlugins}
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
                return <pre className="markdown-pre">{children}</pre>;
              },
            }}
          >
            {content}
          </ReactMarkdown>
        </div>
      ) : (
        <div className="thinking-state" aria-label={loading ? '助手正在生成回答' : '助手正在思考'}>
          <em>{loading ? '正在生成回答' : '正在梳理经营思路'}</em>
        </div>
      )}
    </div>
  );
}
