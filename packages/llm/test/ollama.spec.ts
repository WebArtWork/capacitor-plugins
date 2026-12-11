import { describe, expect, it, vi } from 'vitest';

import {
  Ollama,
  installCommand,
  knownLocations,
  sameModel,
} from '../electron/src/ollama';

function ndjson(lines: unknown[]): Response {
  return new Response(lines.map(line => JSON.stringify(line)).join('\n'));
}

describe('Ollama', () => {
  it('matches model tags', () => {
    expect(sameModel('gemma3', 'gemma3:latest')).toBe(true);
    expect(sameModel('gemma3:4b', 'gemma3:4b')).toBe(true);
    expect(sameModel('gemma3:4b', 'gemma3:1b')).toBe(false);
  });

  it('knows where to install and find it', () => {
    expect(installCommand('win32')?.file).toBe('winget');
    expect(installCommand('darwin')?.args).toContain('ollama');
    expect(installCommand('linux')).toBeUndefined();
    expect(knownLocations('win32', { LOCALAPPDATA: 'C:\\L' })[0]).toContain(
      'ollama.exe',
    );
  });

  it('reports pull progress over all layers', async () => {
    const fetcher = vi.fn(async () =>
      ndjson([
        { status: 'pulling manifest' },
        { status: 'pulling', digest: 'a', total: 100, completed: 50 },
        { status: 'pulling', digest: 'b', total: 100, completed: 0 },
        { status: 'pulling', digest: 'b', total: 100, completed: 100 },
        { status: 'success' },
      ]),
    );
    const progress: number[] = [];
    await new Ollama(fetcher as typeof fetch).pull('m', value =>
      progress.push(value),
    );
    expect(progress).toEqual([0.5, 0.25, 0.75, 1]);
  });

  it('streams chat answers and maps options', async () => {
    const fetcher = vi.fn(async () =>
      ndjson([
        { message: { content: 'Hi' } },
        { message: { content: ' there' } },
        { done: true },
      ]),
    );
    const pieces: string[] = [];
    const text = await new Ollama(fetcher as typeof fetch).chat(
      {
        model: 'm',
        messages: [{ role: 'user', content: 'q' }],
        temperature: 0.5,
        maxOutputTokens: 9,
      },
      piece => pieces.push(piece),
      new AbortController().signal,
    );
    expect(text).toBe('Hi there');
    expect(pieces).toEqual(['Hi', ' there']);
    const body = JSON.parse(
      (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(body.options).toEqual({ temperature: 0.5, num_predict: 9 });
  });

  it('turns an error line into an error', async () => {
    const fetcher = vi.fn(async () => ndjson([{ error: 'model not found' }]));
    await expect(
      new Ollama(fetcher as typeof fetch).chat(
        { model: 'x', messages: [] },
        () => undefined,
        new AbortController().signal,
      ),
    ).rejects.toThrow('model not found');
  });

  it('is not running when the server does not answer', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(await new Ollama(fetcher as typeof fetch).version()).toBeNull();
  });
});
