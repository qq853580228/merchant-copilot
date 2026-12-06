import { describe, expect, it } from 'vitest';
import type { Message } from '../types';
import { findPreviousUserContent, formatDuration, getConversationTitle } from './chat';

describe('chat utilities', () => {
  it('normalizes question whitespace and creates a bounded conversation title', () => {
    expect(getConversationTitle('  店铺利润下滑，\n  应该先排查什么？  ')).toBe(
      '店铺利润下滑， 应该先排查什么？',
    );
    expect(getConversationTitle('')).toBe('新的经营会话');

    const title = getConversationTitle('这是一个特别长的经营问题🙂'.repeat(5));
    expect(Array.from(title)).toHaveLength(21);
    expect(title.endsWith('…')).toBe(true);
  });

  it('formats latency values for compact answer metadata', () => {
    expect(formatDuration(820)).toBe('820 ms');
    expect(formatDuration(1820)).toBe('1.82 s');
    expect(formatDuration(12_000)).toBe('12.0 s');
    expect(formatDuration(null)).toBe('—');
  });

  it('finds the user prompt associated with an assistant answer', () => {
    const messages = [
      { id: 'u1', role: 'user', content: '第一个问题' },
      { id: 'a1', role: 'assistant', content: '第一个回答' },
      { id: 'u2', role: 'user', content: '第二个问题' },
      { id: 'a2', role: 'assistant', content: '第二个回答' },
    ] as Message[];

    expect(findPreviousUserContent(messages, 3)).toBe('第二个问题');
    expect(findPreviousUserContent(messages, 0)).toBe('');
  });
});
