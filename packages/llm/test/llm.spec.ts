import { describe, expect, it, vi } from 'vitest';

import type { LlmBridge } from '../src/bridge';
import type { AvailabilityStatus } from '../src/definitions';
import { LlmImplementation } from '../src/llm';

function bridge(status: AvailabilityStatus = 'unavailable') {
  const listeners = new Map<string, (event: unknown) => void>();
  const mock = {
    getAvailability: vi.fn(async () => ({ status })),
    downloadModel: vi.fn(async () => undefined),
    createChat: vi.fn(async () => undefined),
    deleteChat: vi.fn(async () => undefined),
    generate: vi.fn(async ({ prompt }: { prompt: string }) => ({
      text: `device: ${prompt}`,
    })),
    cancelGeneration: vi.fn(async () => undefined),
    configureOllama: vi.fn(async () => undefined),
    getRuntime: vi.fn(),
    installRuntime: vi.fn(),
    removeModel: vi.fn(),
    addListener: vi.fn(
      async (name: string, listener: (event: unknown) => void) => {
        listeners.set(name, listener);
        return { remove: async () => undefined };
      },
    ),
  };
  return { mock: mock as unknown as LlmBridge & typeof mock, listeners };
}

function sse(chunks: string[]): Response {
  const body = chunks
    .map(
      text =>
        `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
    )
    .join('');
  return new Response(`${body}data: [DONE]\n\n`, { status: 200 });
}

describe('LlmImplementation', () => {
  it('prefers the device on native and the server on the web', async () => {
    for (const [platform, expected] of [
      ['android', 'device'],
      ['web', 'server'],
    ] as const) {
      const llm = new LlmImplementation(
        bridge('available').mock,
        () => platform,
      );
      await llm.configure({ server: { url: 'https://api.test/v1' } });
      expect((await llm.getAvailability()).backend).toBe(expected);
    }
  });

  it('falls back to the server when the device has no model', async () => {
    const llm = new LlmImplementation(bridge('unavailable').mock, () => 'ios');
    expect((await llm.getAvailability()).backend).toBeNull();
    await expect(llm.createChat()).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
    await llm.configure({ server: { url: 'https://api.test/v1' } });
    expect((await llm.createChat()).backend).toBe('server');
  });

  it('runs device chats on the bridge with the chat defaults', async () => {
    const { mock } = bridge('available');
    const llm = new LlmImplementation(mock, () => 'android');
    const { id } = await llm.createChat({
      instructions: 'Be short.',
      temperature: 0.2,
    });
    expect(mock.createChat).toHaveBeenCalledWith(
      expect.objectContaining({
        id,
        instructions: 'Be short.',
        temperature: 0.2,
      }),
    );
    expect(await llm.streamText({ chatId: id, prompt: 'Hi' })).toEqual({
      text: 'device: Hi',
    });
    expect(mock.generate).toHaveBeenCalledWith(
      expect.objectContaining({ chatId: id, temperature: 0.2, stream: true }),
    );
  });

  it('streams server answers and keeps the conversation', async () => {
    const fetcher = vi.fn(async () => sse(['Hel', 'lo']));
    const llm = new LlmImplementation(
      bridge().mock,
      () => 'web',
      fetcher as typeof fetch,
    );
    await llm.configure({
      server: {
        url: 'https://api.test/v1/',
        model: 'm',
        headers: async () => ({ Authorization: 'Bearer t' }),
      },
    });
    const chunks: string[] = [];
    await llm.addListener('textChunk', (event: { text: string }) =>
      chunks.push(event.text),
    );
    const { id } = await llm.createChat({ instructions: 'Sys' });
    expect(await llm.streamText({ chatId: id, prompt: 'Q1' })).toEqual({
      text: 'Hello',
    });
    expect(chunks).toEqual(['Hel', 'lo']);
    await llm.streamText({ chatId: id, prompt: 'Q2' });
    const [url, init] = fetcher.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.test/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer t',
    );
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: 'm',
      stream: true,
      messages: [
        { role: 'system', content: 'Sys' },
        { role: 'user', content: 'Q1' },
        { role: 'assistant', content: 'Hello' },
        { role: 'user', content: 'Q2' },
      ],
    });
  });

  it('allows one message at a time and cancels', async () => {
    const fetcher = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          ),
        ),
    );
    const llm = new LlmImplementation(
      bridge().mock,
      () => 'web',
      fetcher as unknown as typeof fetch,
    );
    await llm.configure({ server: { url: 'https://api.test' } });
    const { id } = await llm.createChat();
    const first = llm.generateText({ chatId: id, prompt: 'A' });
    await expect(
      llm.generateText({ chatId: id, prompt: 'B' }),
    ).rejects.toMatchObject({
      code: 'GENERATION_IN_PROGRESS',
    });
    await llm.cancelGeneration({ chatId: id });
    await expect(first).rejects.toMatchObject({ code: 'GENERATION_CANCELED' });
  });

  it('rejects duplicate and unknown chats', async () => {
    const llm = new LlmImplementation(
      bridge('available').mock,
      () => 'android',
    );
    await llm.createChat({ id: 'a' });
    await expect(llm.createChat({ id: 'a' })).rejects.toMatchObject({
      code: 'CHAT_ALREADY_EXISTS',
    });
    await expect(
      llm.generateText({ chatId: 'x', prompt: 'p' }),
    ).rejects.toMatchObject({
      code: 'CHAT_NOT_FOUND',
    });
  });

  it('reports server errors with their message', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { message: 'quota' } }), {
          status: 429,
        }),
    );
    const llm = new LlmImplementation(
      bridge().mock,
      () => 'web',
      fetcher as typeof fetch,
    );
    await llm.configure({ server: { url: 'https://api.test' } });
    const { id } = await llm.createChat();
    await expect(
      llm.generateText({ chatId: id, prompt: 'p' }),
    ).rejects.toMatchObject({
      code: 'GENERATION_FAILED',
      message: 'The server answered 429: quota',
    });
  });
});
