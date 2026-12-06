export interface SseEvent {
  event: string;
  data: string;
}

export class SseDataError extends Error {
  constructor() {
    super('SSE 事件 data 不是有效的 JSON');
    this.name = 'SseDataError';
  }
}

function parseEventBlock(block: string): SseEvent | null {
  let event = 'message';
  const dataLines: string[] = [];

  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue;

    const colonIndex = line.indexOf(':');
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
    let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'event') event = value || 'message';
    if (field === 'data') dataLines.push(value);
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
}

/** Incrementally parses SSE bytes without assuming that events align with network chunks. */
export class SseParser {
  private readonly decoder = new TextDecoder();
  private buffer = '';

  push(chunk: Uint8Array): SseEvent[] {
    this.buffer += this.decoder.decode(chunk, { stream: true });
    return this.drain(false);
  }

  end(): SseEvent[] {
    this.buffer += this.decoder.decode();
    return this.drain(true);
  }

  private drain(includeTrailingEvent: boolean): SseEvent[] {
    const events: SseEvent[] = [];
    const separator = /\r?\n\r?\n/;

    let match = separator.exec(this.buffer);
    while (match) {
      const parsed = parseEventBlock(this.buffer.slice(0, match.index));
      if (parsed) events.push(parsed);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      match = separator.exec(this.buffer);
    }

    if (includeTrailingEvent && this.buffer.length > 0) {
      const parsed = parseEventBlock(this.buffer);
      if (parsed) events.push(parsed);
      this.buffer = '';
    }

    return events;
  }
}

export function parseSseData<T>(data: string): T {
  try {
    return JSON.parse(data) as T;
  } catch {
    throw new SseDataError();
  }
}
