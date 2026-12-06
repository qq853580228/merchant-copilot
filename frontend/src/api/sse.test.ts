import { describe, expect, it } from 'vitest';
import { parseSseData, SseDataError, SseParser, type SseEvent } from './sse';

const encoder = new TextEncoder();

function parseInPieces(pieces: string[]): SseEvent[] {
  const parser = new SseParser();
  const events = pieces.flatMap((piece) => parser.push(encoder.encode(piece)));
  events.push(...parser.end());
  return events;
}

describe('SseParser', () => {
  it('reassembles events and UTF-8 characters across arbitrary chunks', () => {
    const bytes = encoder.encode(
      'event: meta\ndata: {"messageId":"m1","model":"经营模型"}\n\n' +
        'event: delta\ndata: {"content":"你好，商家"}\n\n',
    );
    const parser = new SseParser();
    const events: SseEvent[] = [];

    for (const byte of bytes) events.push(...parser.push(Uint8Array.of(byte)));
    events.push(...parser.end());

    expect(events).toHaveLength(2);
    expect(parseSseData(events[0].data)).toEqual({ messageId: 'm1', model: '经营模型' });
    expect(parseSseData(events[1].data)).toEqual({ content: '你好，商家' });
  });

  it('handles CRLF delimiters split between chunks and multiple events', () => {
    const events = parseInPieces([
      'event: delta\r\n',
      'data: {"content":"第一段"}\r',
      '\n\r',
      '\nevent: done\r\ndata: {"messageId":"m1",',
      '"status":"done"}\r\n\r\n',
    ]);

    expect(events.map((event) => event.event)).toEqual(['delta', 'done']);
    expect(parseSseData(events[0].data)).toEqual({ content: '第一段' });
    expect(parseSseData(events[1].data)).toEqual({ messageId: 'm1', status: 'done' });
  });

  it('joins multi-line data fields with a newline before JSON parsing', () => {
    const [event] = parseInPieces([
      'event: delta\ndata: {\n',
      'data: "content":"第一行\\n第二行"\n',
      'data: }\n\n',
    ]);

    expect(event.data).toBe('{\n"content":"第一行\\n第二行"\n}');
    expect(parseSseData(event.data)).toEqual({ content: '第一行\n第二行' });
  });

  it('reports malformed JSON without losing the parsed protocol event', () => {
    const [event] = parseInPieces(['event: delta\ndata: {"content":bad json}\n\n']);

    expect(event.event).toBe('delta');
    expect(() => parseSseData(event.data)).toThrow(SseDataError);
    expect(() => parseSseData(event.data)).toThrow('SSE 事件 data 不是有效的 JSON');
  });

  it('flushes a final unterminated event and ignores comment-only heartbeats', () => {
    const parser = new SseParser();
    expect(parser.push(encoder.encode(': heartbeat\n\n'))).toEqual([]);
    parser.push(encoder.encode('event: done\ndata: {"status":"done"}'));

    expect(parser.end()).toEqual([{ event: 'done', data: '{"status":"done"}' }]);
  });
});
