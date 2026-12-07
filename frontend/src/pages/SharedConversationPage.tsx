import { useQuery } from '@tanstack/react-query';
import { Alert, Spin } from 'antd';
import { useEffect, useMemo } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { getSharedConversation } from '@/api/client';
import { MessageBubble } from '@/components/MessageBubble';

const noop = () => undefined;

/** 公开只读分享页：链接即凭证，不需要登录 */
export function SharedConversationPage() {
  const { token = '' } = useParams();
  const location = useLocation();
  const query = useQuery({
    queryKey: ['shared-conversation', token],
    queryFn: ({ signal }) => getSharedConversation(token, signal),
    enabled: Boolean(token),
    retry: false,
  });

  // 消息级分享会带 ?messages=id1,id2，仅展示选中的消息
  const selectedIds = useMemo(() => {
    const raw = new URLSearchParams(location.search).get('messages');
    if (!raw) return null;
    return new Set(raw.split(',').filter(Boolean));
  }, [location.search]);

  const visibleMessages = useMemo(() => {
    const list = query.data?.messages ?? [];
    return selectedIds ? list.filter((item) => selectedIds.has(item.id)) : list;
  }, [query.data, selectedIds]);

  // 消息级分享链接带 #message-<id>，数据就绪后定位到对应消息
  useEffect(() => {
    if (!query.data || !location.hash.startsWith('#message-')) return;
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    target?.scrollIntoView({ block: 'center' });
  }, [location.hash, query.data]);

  return (
    <div className="share-page">
      <header className="share-header">
        <div className="share-brand">
          <span className="share-brand-mark" aria-hidden="true">
            策
          </span>
          <span>店策 Copilot · 会话分享</span>
        </div>
        <h1 className="share-title">{query.data?.title || '经营会话'}</h1>
        <p className="share-subtitle">只读分享 · AI 建议仅供参考</p>
      </header>

      <main className="share-body">
        {query.isLoading && (
          <div className="share-loading">
            <Spin size="large" />
          </div>
        )}

        {query.isError && (
          <Alert
            type="error"
            showIcon
            message="分享内容无法查看"
            description="链接可能已失效，或原会话已被删除。"
          />
        )}

        {query.data && visibleMessages.length === 0 && (
          <Alert
            type="warning"
            showIcon
            message="没有可展示的消息"
            description="分享的消息可能已被删除，请向分享者重新获取链接。"
          />
        )}

        {query.data && visibleMessages.length > 0 && (
          <div className="share-messages">
            {visibleMessages.map((message) => (
              <div key={message.id} id={`message-${message.id}`} className="share-message">
                <MessageBubble
                  message={message}
                  canRegenerate={false}
                  onRetry={noop}
                  onRegenerate={noop}
                />
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="share-footer">由店策 Copilot 生成的经营分析内容</footer>
    </div>
  );
}
