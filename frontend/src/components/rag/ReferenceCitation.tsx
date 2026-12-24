import { RightOutlined } from '@ant-design/icons';
import ReactMarkdown from 'react-markdown';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkGfm from 'remark-gfm';
import type { RagReference } from '@/types/sse';
import '@/styles/ai-widgets.css';

interface ReferenceCitationProps {
  reference: RagReference;
  isLastItem: boolean;
}

/** RAG 答案溯源：来源行可展开/收起，正文按 Markdown 渲染原文片段 */
export function ReferenceCitation({ reference, isLastItem }: ReferenceCitationProps) {
  return (
    <details className="rag-reference" style={{marginBottom: isLastItem ? '6px' : 0}}>
      <summary>
        <RightOutlined className="rag-reference-arrow" aria-hidden />
        <span className="rag-reference-title">
          来源：{reference.sourcePath}#片段{reference.chunkIndex}
        </span>
        {typeof reference.score === 'number' && (
          <span className="rag-reference-score" title="相关度得分">
            {reference.score.toFixed(2)}
          </span>
        )}
      </summary>
      <div className="rag-reference-content">
        <ReactMarkdown remarkPlugins={[remarkGfm, remarkCjkFriendly]}>
          {reference.content}
        </ReactMarkdown>
      </div>
    </details>
  );
}
