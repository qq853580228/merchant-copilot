import { useState } from 'react';
import { Button, Input, List, Tag, Upload } from 'antd';
import { InboxOutlined, SearchOutlined } from '@ant-design/icons';
import { indexRagDocument, searchRag, type RagSearchHit } from '@/api/client';

/** RAG 知识库：文档入库（上传）+ 向量检索（搜索），契约见 §1.5 /api/rag/* */
export function KnowledgePage() {
  const [uploading, setUploading] = useState(false);
  const [uploadTip, setUploadTip] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<RagSearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const handleUpload = async (file: File) => {
    setUploading(true);
    setUploadTip(null);
    try {
      const content = await file.text();
      const { documentId } = await indexRagDocument({ sourcePath: file.name, content });
      setUploadTip(`已入库：${file.name}（文档 #${documentId}）`);
    } catch {
      setUploadTip(`上传失败：${file.name}`);
    } finally {
      setUploading(false);
    }
  };

  const handleSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    try {
      setHits(await searchRag(q));
    } catch {
      setHits(null);
      setSearchError('检索失败，请稍后重试');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="chat-panel-content knowledge-page">
      <h2>知识库</h2>
      <section className="knowledge-section">
        <h3>文档入库</h3>
        <Upload
          accept=".txt,.md"
          showUploadList={false}
          beforeUpload={(file) => {
            void handleUpload(file);
            return false;
          }}
        >
          <Button icon={<InboxOutlined />} loading={uploading} type="primary">
            选择文件上传
          </Button>
        </Upload>
        {uploadTip && <p className="knowledge-upload-tip">{uploadTip}</p>}
      </section>
      <section className="knowledge-section">
        <h3>知识检索</h3>
        <Input.Search
          placeholder="输入问题检索知识库"
          enterButton={
            <Button icon={<SearchOutlined />} type="primary" loading={searching}>
              搜索
            </Button>
          }
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onSearch={() => void handleSearch()}
        />
        {searchError && <p className="knowledge-search-error">{searchError}</p>}
        {hits && (
          <List
            className="knowledge-results"
            dataSource={hits}
            locale={{ emptyText: '没有命中结果' }}
            renderItem={(hit) => (
              <List.Item>
                <List.Item.Meta
                  title={
                    <span>
                      {hit.sourcePath ?? '未知来源'}{' '}
                      <Tag color="blue">score {hit.score.toFixed(3)}</Tag>
                    </span>
                  }
                  description={hit.content}
                />
              </List.Item>
            )}
          />
        )}
      </section>
    </div>
  );
}
