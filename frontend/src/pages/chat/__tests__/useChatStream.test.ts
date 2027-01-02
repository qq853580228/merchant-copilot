/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { streamConversationMessage, StreamRequestError } from '@/api/stream';
import { requestStopMessage } from '@/api/client';
import { toast } from '@/utils/toast';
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
    sessionStorage.clear();
    vi.mocked(requestStopMessage).mockResolvedValue(undefined);
    // 环境可能没有 rAF：用宏任务桩保证节流缓冲可推进
    vi.stubGlobal(
      'requestAnimationFrame',
      (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
    );
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    vi.mocked(streamConversationMessage).mockImplementation(async (options) => {
      options.onMeta({
        messageId: 'srv-1',
        userMessageId: 'u1',
        model: 'test-model',
        generationId: 'gen-1',
      });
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
    // 目标消息已落库：不必等 meta，直接用目标消息 id 调停止接口（此时没有代次，服务端按消息 id 处理）
    expect(requestStopMessage).toHaveBeenCalledWith('c1', 'a1', undefined);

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
      emit:
        | ((meta: {
            messageId: string;
            userMessageId: string;
            model: string;
            generationId?: string;
          }) => void)
        | null;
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

    // meta 到达：立刻用服务端 id + 本次代次调停止接口，然后断开连接
    await act(async () => {
      metaHolder.emit?.({
        messageId: 'srv-slow',
        userMessageId: 'u1',
        model: 'test-model',
        generationId: 'gen-slow',
      });
      await started;
    });
    expect(requestStopMessage).toHaveBeenCalledWith('c1', 'srv-slow', 'gen-slow');
  });

  it('停止带 meta 下发的代次：服务端只取消这一轮生成', async () => {
    vi.mocked(streamConversationMessage).mockImplementationOnce(
      (options) =>
        new Promise((_resolve, reject) => {
          options.onMeta({
            messageId: 'srv-1',
            userMessageId: 'u1',
            model: 'test-model',
            generationId: 'gen-1',
          });
          options.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const { result } = renderHook(
      () => useChatStream({ activeId: 'c1', onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
      { wrapper },
    );

    let started: Promise<void> | undefined;
    await act(async () => {
      started = result.current.startStream({ conversationId: 'c1', content: '问题' });
    });
    await act(async () => {
      result.current.stopStreaming();
    });

    // 迟到的旧停止请求会带上旧代次，服务端据此忽略，不会取消重新生成的新一轮
    expect(requestStopMessage).toHaveBeenCalledWith('c1', 'srv-1', 'gen-1');
    await act(async () => {
      await started;
    });
  });

  it('非深度停止免回查：不请求 /messages/page，本地已停止结果与新 model 直接定格', async () => {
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
    // 若发生回查会读到上一轮已落库的旧回答：非深度停止不应发起回查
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
          options.onMeta({ messageId: 'a1', userMessageId: 'u1', model: 'new-model' });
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

    // 非深度停止免回查：无 /messages/page 请求，正文/状态/model 均为本地结果
    expect(invalidateSpy).not.toHaveBeenCalled();
    const assistant = queryClient
      .getQueryData<MessagePage>(messagesKey('c1'))
      ?.items.find((item) => item.id === 'a1');
    expect(assistant?.status).toBe('stopped');
    expect(assistant?.content).toBe('');
    expect(assistant?.durationMs).not.toBe(6713);
    expect(assistant?.model).toBe('new-model');
    invalidateSpy.mockRestore();
  });

  it('停止接口落定前保持停止中：期间不允许发起新一轮生成，落定后恢复', async () => {
    let resolveStop: (() => void) | undefined;
    vi.mocked(requestStopMessage).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveStop = resolve;
        }),
    );
    vi.mocked(streamConversationMessage).mockImplementationOnce(
      (options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const { result } = renderHook(
      () => useChatStream({ activeId: 'c1', onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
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
    // /stop 未返回：保持停止中，此时发起重新生成会把新一轮当成要停的那一轮取消
    expect(result.current.stopping).toBe(true);

    await act(async () => {
      resolveStop?.();
      await started;
    });
    expect(result.current.stopping).toBe(false);
  });

  it('停止接口重试仍失败：不立即解除停止中，避免新一轮被误杀', async () => {
    vi.mocked(requestStopMessage).mockRejectedValue(new Error('network'));
    const warn = vi.spyOn(toast, 'warning').mockImplementation(() => undefined);
    vi.mocked(streamConversationMessage).mockImplementationOnce(
      (options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const { result } = renderHook(
      () => useChatStream({ activeId: 'c1', onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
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
      await started;
    });

    // 停止接口失败说明服务端可能还在生成：保持禁用，交由兜底超时解除
    expect(vi.mocked(requestStopMessage)).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith('停止生成失败，请稍后重试');
    expect(result.current.stopping).toBe(true);
    warn.mockRestore();
  });

  it('刷新重进：停止中标记跨刷新保留，期间仍拦截新生成', async () => {
    sessionStorage.setItem(
      'chat:stopping-conversation-ids',
      JSON.stringify({ c1: Date.now() }),
    );
    const { result } = renderHook(
      () => useChatStream({ activeId: 'c1', onRequestSucceeded: vi.fn(), onRequestFailed: vi.fn() }),
      { wrapper },
    );

    expect(result.current.stopping).toBe(true);
  });
});
