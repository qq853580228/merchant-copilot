import type { Message } from '../types';

let localMessageSequence = 0;

export function createClientMessageId(): string {
  localMessageSequence += 1;
  return `local-${Date.now()}-${localMessageSequence}`;
}

export function getConversationTitle(content: string, maxLength = 20): string {
  const normalized = content.trim().replace(/\s+/g, ' ');
  if (!normalized) return '新的经营会话';

  const characters = Array.from(normalized);
  return characters.length > maxLength ? `${characters.slice(0, maxLength).join('')}…` : normalized;
}

export function formatDuration(milliseconds?: number | null): string {
  if (milliseconds === undefined || milliseconds === null || !Number.isFinite(milliseconds)) {
    return '—';
  }
  if (milliseconds < 1000) return `${Math.max(0, Math.round(milliseconds))} ms`;
  return `${(milliseconds / 1000).toFixed(milliseconds >= 10_000 ? 1 : 2)} s`;
}

export function formatConversationTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('zh-CN', {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: '2-digit',
    day: '2-digit',
  });
}

export function findPreviousUserContent(messages: Message[], assistantIndex: number): string {
  for (let index = assistantIndex - 1; index >= 0; index -= 1) {
    if (messages[index].role === 'user') return messages[index].content;
  }
  return '';
}
