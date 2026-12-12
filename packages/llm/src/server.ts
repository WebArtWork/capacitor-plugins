import type { ServerConfig } from './definitions';
import { LlmError } from './errors';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ServerRequest {
  messages: ChatMessage[];
  model?: string;
  maxOutputTokens?: number;
  temperature?: number;
  /** Called with each new piece of the answer; when set, the answer is streamed. */
  onText?: (text: string) => void;
  signal: AbortSignal;
}

/** Sends one chat completion to an OpenAI-compatible server and returns the whole answer. */
export async function complete(
  config: ServerConfig,
  request: ServerRequest,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const stream = request.onText !== undefined;
  const body: Record<string, unknown> = {
    messages: request.messages,
    stream,
  };
  const model = request.model ?? config.model;
  if (model) {
    body.model = model;
  }
  if (request.temperature !== undefined) {
    body.temperature = request.temperature;
  }
  if (request.maxOutputTokens !== undefined) {
    body.max_tokens = request.maxOutputTokens;
  }
  const extra =
    typeof config.headers === 'function'
      ? await config.headers()
      : config.headers;
  let response: Response;
  try {
    response = await fetcher(
      `${config.url.replace(/\/+$/, '')}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': stream ? 'text/event-stream' : 'application/json',
          ...extra,
        },
        body: JSON.stringify(body),
        signal: request.signal,
      },
    );
  } catch (error) {
    throw failure(
      error,
      request.signal,
      `The server at ${config.url} did not answer`,
    );
  }
  if (!response.ok) {
    throw new LlmError(
      `The server answered ${response.status}: ${await errorText(response)}`,
      'GENERATION_FAILED',
    );
  }
  try {
    if (!stream) {
      const json = (await response.json()) as CompletionResponse;
      return json.choices?.[0]?.message?.content ?? '';
    }
    let text = '';
    for await (const data of serverSentEvents(response)) {
      if (data === '[DONE]') {
        break;
      }
      const chunk = parseChunk(data);
      if (chunk) {
        text += chunk;
        request.onText?.(chunk);
      }
    }
    return text;
  } catch (error) {
    throw failure(error, request.signal, 'The server stopped answering');
  }
}

interface CompletionResponse {
  choices?: { message?: { content?: string | null } }[];
}

interface CompletionChunk {
  choices?: { delta?: { content?: string | null } }[];
  error?: { message?: string } | string;
}

/** The text of one streamed chunk; throws when the server streamed an error. */
export function parseChunk(data: string): string {
  let json: CompletionChunk;
  try {
    json = JSON.parse(data) as CompletionChunk;
  } catch {
    return '';
  }
  if (json.error) {
    const message =
      typeof json.error === 'string' ? json.error : json.error.message;
    throw new LlmError(message ?? 'The server failed', 'GENERATION_FAILED');
  }
  return json.choices?.[0]?.delta?.content ?? '';
}

/** The `data` of each server-sent event, as text, multi-line data joined with newlines. */
export async function* serverSentEvents(
  response: Response,
): AsyncGenerator<string> {
  if (!response.body) {
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let data: string[] = [];
  const flushLine = function* (line: string): Generator<string> {
    if (line === '') {
      if (data.length) {
        yield data.join('\n');
        data = [];
      }
      return;
    }
    if (line.startsWith('data:')) {
      data.push(line.slice(5).replace(/^ /, ''));
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let newline: number;
    while ((newline = buffer.search(/\r?\n|\r/)) >= 0) {
      const line = buffer.slice(0, newline);
      const length =
        buffer[newline] === '\r' && buffer[newline + 1] === '\n' ? 2 : 1;
      buffer = buffer.slice(newline + length);
      yield* flushLine(line);
    }
    if (done) {
      break;
    }
  }
  if (buffer) {
    yield* flushLine(buffer);
  }
  yield* flushLine('');
}

async function errorText(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const json = JSON.parse(text) as { error?: { message?: string } | string };
    const message =
      typeof json.error === 'string' ? json.error : json.error?.message;
    if (message) {
      return message;
    }
  } catch {
    // Not JSON: use the text.
  }
  return text.slice(0, 300) || response.statusText;
}

function failure(error: unknown, signal: AbortSignal, fallback: string): Error {
  if (signal.aborted) {
    return new LlmError('The generation was canceled.', 'GENERATION_CANCELED');
  }
  if (error instanceof LlmError) {
    return error;
  }
  const message = error instanceof Error ? error.message : String(error);
  return new LlmError(`${fallback}: ${message}`, 'GENERATION_FAILED');
}
