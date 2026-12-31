/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { streamConversationMessage, StreamRequestError } from '@/api/stream';
import { requestStopMessage } from '@/api/client';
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

vi.mock('@/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/client')>();
  return {
    ...actual,
    requestStopMessage: vi.fn().mockResolvedValue(undefined),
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

  it('meta 之后流失败：占位 id 纠正为服务端 id，重试才能定位到该轮消息', async () => {
    vi.mocked(streamConversationMessage).mockImplementationOnce(async (options) => {
      options.onMeta({ messageId: 'srv-rate', userMessageId: 'u1', model: 'test-model' });
      options.onDelta('已生成一半');
      throw new StreamRequestError('请求过于频繁，请稍后再试');
    });
    const { result } = renderHook(
      () => useChatStream({ activeId: null, onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
      { wrapper },
    );

    await act(async () => {
      await result.current.startStream({ conversationId: 'c1', content: '上个月销售额' });
    });

    const assistant = queryClient
      .getQueryData<MessagePage>(messagesKey('c1'))
      ?.items.find((item) => item.role === 'assistant');
    expect(assistant?.id).toBe('srv-rate');
    expect(assistant?.status).toBe('error');
    // 失败前已生成的正文保留
    expect(assistant?.content).toBe('已生成一半');
    // 失败信息随消息 id 迁移，重试仍能拿到原文案
    expect(result.current.failures['srv-rate']?.message).toBe('请求过于频繁，请稍后再试');
  });

  it('重新生成时已有服务端 id：meta 未到达也能直接调停止接口', async () => {
    vi.mocked(streamConversationMessage).mockImplementationOnce(
      (options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const { result } = renderHook(
      () => useChatStream({ activeId: null, onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
      { wrapper },
    );

    let started: Promise<void> | undefined;
    await act(async () => {
      started = result.current.startStream({
        conversationId: 'c1',
        content: '原问题',
        regenerate: true,
        replaceAssistantId: 'a1',
        targetMessageId: 'a1',
      });
    });

    await act(async () => {
      result.current.stopStreaming();
    });
    // 目标消息已落库：不必等 meta，直接用目标消息 id 调停止接口
    expect(requestStopMessage).toHaveBeenCalledWith('c1', 'a1');

    await act(async () => {
      await started;
    });
    const assistant = queryClient
      .getQueryData<MessagePage>(messagesKey('c1'))
      ?.items.find((item) => item.id === 'a1');
    expect(assistant?.status).toBe('stopped');
  });

  it('meta 未到达就停止：拿到 serverMessageId 后先调停止接口再断开', async () => {
    const metaHolder: {
      emit: ((meta: { messageId: string; userMessageId: string; model: string }) => void) | null;
    } = { emit: null };
    vi.mocked(streamConversationMessage).mockImplementationOnce(
      (options) =>
        new Promise((_resolve, reject) => {
          metaHolder.emit = (meta) => options.onMeta(meta);
          options.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const { result } = renderHook(
      () => useChatStream({ activeId: null, onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
      { wrapper },
    );

    let started: Promise<void> | undefined;
    await act(async () => {
      started = result.current.startStream({ conversationId: 'c1', content: '慢模型问题' });
    });

    // 首条 meta 未到达时点停止：不能立刻断开（服务端会当作被动断开继续生成）
    await act(async () => {
      result.current.stopStreaming();
    });
    expect(requestStopMessage).not.toHaveBeenCalled();
    const stopped = queryClient
      .getQueryData<MessagePage>(messagesKey('c1'))
      ?.items.find((item) => item.role === 'assistant');
    expect(stopped?.status).toBe('stopped');

    // meta 到达：立刻用服务端 id 调停止接口，然后断开连接
    await act(async () => {
      metaHolder.emit?.({ messageId: 'srv-slow', userMessageId: 'u1', model: 'test-model' });
      await started;
    });
    expect(requestStopMessage).toHaveBeenCalledWith('c1', 'srv-slow');
  });

  it('停止后回查读到上一轮旧回答：不用它覆盖已停止的消息', async () => {
    queryClient.setQueryData<MessagePage>(messagesKey('c1'), {
      items: [
        {
          id: 'u1',
          conversationId: 'c1',
          role: 'user',
          content: '原问题',
          status: 'done',
          createdAt: '2020-01-01T00:00:00.000Z',
        },
        {
          id: 'a1',
          conversationId: 'c1',
          role: 'assistant',
          content: '旧回答',
          status: 'done',
          createdAt: '2020-01-01T00:00:00.000Z',
          durationMs: 6713,
          ttftMs: 1613,
          model: 'old-model',
        },
      ],
      hasMore: false,
      nextCursor: null,
    });
    // 停止请求早于服务端开始本次生成：回查读到的仍是上一轮已落库的旧回答
    const invalidateSpy = vi
      .spyOn(queryClient, 'invalidateQueries')
      .mockImplementation(async () => {
        queryClient.setQueryData<MessagePage>(messagesKey('c1'), {
          items: [
            {
              id: 'a1',
              conversationId: 'c1',
              role: 'assistant',
              content: '旧回答',
              status: 'done',
              createdAt: '2020-01-01T00:00:00.000Z',
              durationMs: 6713,
              ttftMs: 1613,
              reasoningMs: null,
              model: 'old-model',
            },
          ],
          hasMore: false,
          nextCursor: null,
        });
      });
    vi.mocked(streamConversationMessage).mockImplementationOnce(
      (options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const { result } = renderHook(
      () => useChatStream({ activeId: null, onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
      { wrapper },
    );

    let started: Promise<void> | undefined;
    await act(async () => {
      started = result.current.startStream({
        conversationId: 'c1',
        content: '原问题',
        regenerate: true,
        replaceAssistantId: 'a1',
        targetMessageId: 'a1',
      });
    });
    await act(async () => {
      result.current.stopStreaming();
    });
    await act(async () => {
      await started;
    });

    // 回查只用于补思考耗时：正文与状态保留本地已停止的结果，旧回答不能被显示回来
    expect(invalidateSpy).toHaveBeenCalled();
    const assistant = queryClient
      .getQueryData<MessagePage>(messagesKey('c1'))
      ?.items.find((item) => item.id === 'a1');
    expect(assistant?.status).toBe('stopped');
    expect(assistant?.content).toBe('');
    expect(assistant?.durationMs).not.toBe(6713);
    invalidateSpy.mockRestore();
  });
});
