// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MessageBubble } from './MessageBubble';
import type { Message } from '@/types';

const base = {
  id: 'm1',
  createdAt: Date.now(),
} as const;

function msg(overrides: Partial<Message>): Message {
  return { ...base, ...overrides } as Message;
}

describe('<MessageBubble />', () => {
  it('渲染用户消息内容', () => {
    render(
      <MessageBubble
        message={msg({ role: 'user', content: '本月利润为什么下滑？', status: 'done' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('本月利润为什么下滑？')).toBeInTheDocument();
  });

  it('渲染助手消息的 Markdown 内容', () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '# 经营摘要\n\n利润环比下降 8%', status: 'done' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByRole('heading', { name: '经营摘要' })).toBeInTheDocument();
    expect(screen.getByText(/利润环比下降 8%/)).toBeInTheDocument();
  });

  it('渲染中文标点紧邻的加粗标记', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '**下一步：**先确定一个经营目标',
          status: 'done',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('下一步：').tagName).toBe('STRONG');
  });

  it('将 ui 代码块渲染为结构化卡片', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content:
            '```ui\n{"type":"metric","title":"本周概览","items":[{"label":"成交额","value":"¥12,480"}]}\n```',
          status: 'done',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('本周概览')).toBeInTheDocument();
    expect(screen.getByText('¥12,480')).toBeInTheDocument();
    expect(screen.getByText('指标')).toBeInTheDocument();
  });

  it('ui 代码块 JSON 非法时回退展示原文', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '```ui\n{"type":"metric",\n```',
          status: 'done',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('结构化卡片暂时无法解析，以下为原始内容')).toBeInTheDocument();
  });

  it('展示推理过程与用户图片附件', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '结论',
          status: 'done',
          reasoning: '先核对数据口径，再给出建议。',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('思考过程')).toBeInTheDocument();
    expect(screen.getByText('先核对数据口径，再给出建议。')).toBeInTheDocument();

    render(
      <MessageBubble
        message={msg({
          role: 'user',
          content: '看下这张截图',
          status: 'done',
          attachments: [
            {
              id: 'a1',
              url: '/api/uploads/a1',
              name: 'sales.png',
              contentType: 'image/png',
              size: 1024,
            },
          ],
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByAltText('sales.png')).toBeInTheDocument();
  });

  it('流式生成中且无内容时展示思考态', () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '', status: 'streaming' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('助手正在思考')).toBeInTheDocument();
  });

  it('失败态展示重试按钮并触发 onRetry', () => {
    const onRetry = vi.fn();
    const message = msg({ role: 'assistant', content: '', status: 'error' });
    render(
      <MessageBubble
        message={message}
        error={{ message: '生成失败，请重试', retryable: true }}
        canRegenerate={false}
        onRetry={onRetry}
        onRegenerate={vi.fn()}
      />,
    );
    const retryBtn = screen.getByRole('button', { name: /重试/ });
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledWith(message);
  });

  it('canRegenerate 时展示「重新生成」按钮', () => {
    const onRegenerate = vi.fn();
    const message = msg({ role: 'assistant', content: '回答', status: 'done' });
    render(
      <MessageBubble
        message={message}
        canRegenerate
        onRetry={vi.fn()}
        onRegenerate={onRegenerate}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /重新生成/ }));
    expect(onRegenerate).toHaveBeenCalledWith(message);
  });
});
