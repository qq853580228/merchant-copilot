import { describe, expect, it } from 'vitest';
import type { Message } from '@/types';
import { isShareable } from './messages';

function msg(overrides: Partial<Message>): Message {
  return {
    id: 'm1',
    conversationId: 'c1',
    role: 'assistant',
    content: '回答内容',
    status: 'done',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as Message;
}

describe('isShareable', () => {
  it('生成失败的 AI 回答不可分享', () => {
    expect(isShareable(msg({ status: 'error' }))).toBe(false);
    expect(isShareable(msg({ status: 'failed' }))).toBe(false);
  });

  it('已完成与已停止的回答、用户消息可分享', () => {
    expect(isShareable(msg({ status: 'done' }))).toBe(true);
    expect(isShareable(msg({ status: 'stopped' }))).toBe(true);
    expect(isShareable(msg({ role: 'user', status: 'done' }))).toBe(true);
  });

  it('已删除的消息不可分享', () => {
    expect(isShareable(msg({ deleted: true }))).toBe(false);
  });
});
