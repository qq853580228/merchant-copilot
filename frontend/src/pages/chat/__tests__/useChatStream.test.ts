/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { streamConversationMessage } from '@/api/stream';
import { useChatStream } from '../useChatStream';
import { messagesKey } from '../messages';
import type { MessagePage } from '@/types';

vi.mock('@/api/stream', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/stream')>();
  return {
    ...actual,
    streamConversationMessage: vi.fn(),
    resumeConversationStream: vi.fn(),
  };
});

describe('useChatStream', () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);

  beforeEach(() => {
    // 环境可能没有 rAF：用宏任务桩保证节流缓冲可推进
    vi.stubGlobal(
      'requestAnimationFrame',
      (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
    );
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    vi.mocked(streamConversationMessage).mockImplementation(async (options) => {
      options.onMeta({ messageId: 'srv-1', userMessageId: 'u1', model: 'test-model' });
      options.onDelta('hello');
      options.onToolCall?.(
        '{"type":"tool_call","name":"get_sales_summary","status":"start","error":null}',
      );
      options.onToolCall?.('{bad json');
      options.onToolCall?.(
        '{"type":"tool_call","name":"get_sales_summary","status":"done","error":null}',
      );
      options.onDelta(' world');
      return {
        messageId: 'srv-1',
        status: 'done',
        durationMs: 12,
        ttftMs: 5,
        reasoningMs: null,
        promptTokens: 0,
        completionTokens: 0,
      };
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    queryClient.clear();
  });

  it('解析失败不影响文本流，start/done 收集进本地 toolCalls', async () => {
    const { result } = renderHook(
      () => useChatStream({ activeId: null, onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
      { wrapper },
    );

    await act(async () => {
      await result.current.startStream({ conversationId: 'c1', content: '上个月销售额' });
    });

    // 文本流完整：畸形 tool_call 被 catch 跳过，不中断、不丢字
    const page = queryClient.getQueryData<{ items: { role: string; content: string }[] }>(
      messagesKey('c1'),
    );
    const assistant = page?.items.find((item) => item.role === 'assistant');
    expect(assistant?.content).toBe('hello world');
    expect(result.current.failures).toEqual({});

    // tool_call 仅收集不渲染：start + done 各一条，坏 JSON 丢弃
    const keys = Object.keys(result.current.toolCalls);
    expect(keys).toHaveLength(1);
    expect(result.current.toolCalls[keys[0]]).toEqual([
      { name: 'get_sales_summary', status: 'start', error: null },
      { name: 'get_sales_summary', status: 'done', error: null },
    ]);
  });

  it('重新生成保留原排序时间并更新展示时间', async () => {
    const originalCreatedAt = '2020-01-01T00:00:00.000Z';
    queryClient.setQueryData<MessagePage>(messagesKey('c1'), {
      items: [
        {
          id: 'u1',
          conversationId: 'c1',
          role: 'user',
          content: '原问题',
          status: 'done',
          createdAt: originalCreatedAt,
        },
        {
          id: 'a1',
          conversationId: 'c1',
          role: 'assistant',
          content: '旧回答',
          status: 'done',
          createdAt: originalCreatedAt,
          regeneratedAt: originalCreatedAt,
        },
      ],
      hasMore: false,
      nextCursor: null,
    });
    vi.mocked(streamConversationMessage).mockImplementationOnce(async (options) => {
      options.onMeta({ messageId: 'a1', userMessageId: 'u1', model: 'test-model' });
      options.onDelta('新回答');
      return {
        messageId: 'a1',
        status: 'done',
        durationMs: 12,
        ttftMs: 5,
        reasoningMs: null,
        promptTokens: 0,
        completionTokens: 0,
      };
    });
    const { result } = renderHook(
      () => useChatStream({ activeId: null, onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
      { wrapper },
    );

    const regenerationStartedAt = Date.now();
    await act(async () => {
      await result.current.startStream({
        conversationId: 'c1',
        content: '原问题',
        regenerate: true,
        replaceAssistantId: 'a1',
        targetMessageId: 'a1',
      });
    });

    const assistant = queryClient
      .getQueryData<MessagePage>(messagesKey('c1'))
      ?.items.find((item) => item.id === 'a1');
    expect(assistant?.content).toBe('新回答');
    expect(assistant?.createdAt).toBe(originalCreatedAt);
    expect(Date.parse(assistant?.regeneratedAt ?? '')).toBeGreaterThanOrEqual(regenerationStartedAt);
    expect(Date.parse(assistant?.regeneratedAt ?? '')).toBeLessThanOrEqual(Date.now());
  });
});
