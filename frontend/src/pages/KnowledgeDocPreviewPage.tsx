import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getRagDocumentContent } from '@/api/client';
import ReactMarkdown from 'react-markdown';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkGfm from 'remark-gfm';

/** 文档预览页（/knowledge/doc/:id）：渲染 sourcePath + 分块拼接后的纯文本内容 */
export function KnowledgeDocPreviewPage() {
  const { id } = useParams();
  const [doc, setDoc] = useState<{ sourcePath: string; content: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getRagDocumentContent(Number(id))
      .then((data) => {
        if (!cancelled) setDoc(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="chat-panel-content knowledge-page">
      <h2>文档预览</h2>
      {failed && <p className="knowledge-search-error">文档不存在或已删除</p>}
      {!failed && !doc && <p className="knowledge-upload-tip">加载中…</p>}
      {doc && (
        <section className="knowledge-section">
          <h3>{doc.sourcePath}</h3>
          <ReactMarkdown remarkPlugins={[remarkGfm, remarkCjkFriendly]}>{doc.content}</ReactMarkdown>
        </section>
      )}
    </div>
  );
}
