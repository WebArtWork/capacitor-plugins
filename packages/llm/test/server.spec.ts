import { describe, expect, it } from 'vitest';

import { parseChunk, serverSentEvents } from '../src/server';

function streamOf(parts: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        parts.forEach(part => controller.enqueue(encoder.encode(part)));
        controller.close();
      },
    }),
  );
}

describe('serverSentEvents', () => {
  it('joins events split across chunks and line endings', async () => {
    const events: string[] = [];
    for await (const data of serverSentEvents(
      streamOf([
        'data: a\r\n',
        '\r\ndata:b\n',
        'data: c\n\n: comment\n\nda',
        'ta: d',
      ]),
    )) {
      events.push(data);
    }
    expect(events).toEqual(['a', 'b\nc', 'd']);
  });
});

describe('parseChunk', () => {
  it('reads the delta and throws streamed errors', () => {
    expect(parseChunk('{"choices":[{"delta":{"content":"x"}}]}')).toBe('x');
    expect(parseChunk('{"choices":[{"delta":{}}]}')).toBe('');
    expect(parseChunk('not json')).toBe('');
    expect(() => parseChunk('{"error":{"message":"bad"}}')).toThrow('bad');
  });
});
