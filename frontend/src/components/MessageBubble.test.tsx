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
