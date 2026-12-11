import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_HOST = 'http://127.0.0.1:11434';
export const DEFAULT_MODEL = 'gemma3:4b';

export interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export class OllamaError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

/** Runs a program and resolves with its output, or `null` when it is missing or fails. */
export type Runner = (file: string, args: string[]) => Promise<string | null>;

const run: Runner = (file, args) =>
  new Promise(resolve => {
    execFile(
      file,
      args,
      { timeout: 10_000, windowsHide: true },
      (error, stdout, stderr) => resolve(error ? null : `${stdout}${stderr}`),
    );
  });

/** Where Ollama's program usually is when it is not on the PATH (an app just installed it, or macOS GUI apps). */
export function knownLocations(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA;
    return local ? [join(local, 'Programs', 'Ollama', 'ollama.exe')] : [];
  }
  if (platform === 'darwin') {
    return [
      '/Applications/Ollama.app/Contents/Resources/ollama',
      '/opt/homebrew/bin/ollama',
      '/usr/local/bin/ollama',
    ];
  }
  return ['/usr/local/bin/ollama', '/usr/bin/ollama'];
}

/** How Ollama is installed without a terminal: winget on Windows, Homebrew on macOS. Linux needs a terminal (sudo). */
export function installCommand(
  platform: NodeJS.Platform = process.platform,
): { file: string; args: string[] } | undefined {
  if (platform === 'win32') {
    return {
      file: 'winget',
      args: [
        'install',
        '--id',
        'Ollama.Ollama',
        '--exact',
        '--silent',
        '--accept-source-agreements',
        '--accept-package-agreements',
      ],
    };
  }
  if (platform === 'darwin') {
    return { file: 'brew', args: ['install', '--cask', 'ollama'] };
  }
  return undefined;
}

/** `gemma3` is stored as `gemma3:latest`. */
export function sameModel(a: string, b: string): boolean {
  const full = (name: string) => (name.includes(':') ? name : `${name}:latest`);
  return full(a) === full(b);
}

/** A small client for Ollama's REST API, on the built-in fetch, plus finding, installing and starting Ollama. */
export class Ollama {
  host = DEFAULT_HOST;
  model = DEFAULT_MODEL;

  constructor(
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
    private readonly runner: Runner = run,
    private readonly platform: NodeJS.Platform = process.platform,
  ) {}

  /** The server's version, or `null` when it does not answer. */
  async version(): Promise<string | null> {
    try {
      const response = await this.request('/api/version', { timeoutMs: 2000 });
      return ((await response.json()) as { version?: string }).version ?? '';
    } catch {
      return null;
    }
  }

  /** The path or name of Ollama's program, or `null` when it is not installed. */
  async binary(): Promise<string | null> {
    if ((await this.runner('ollama', ['--version'])) !== null) {
      return 'ollama';
    }
    return knownLocations(this.platform).find(path => existsSync(path)) ?? null;
  }

  async models(): Promise<{ name: string; sizeBytes: number }[]> {
    const response = await this.request('/api/tags', { timeoutMs: 10_000 });
    const body = (await response.json()) as {
      models?: { name: string; size?: number }[];
    };
    return (body.models ?? []).map(model => ({
      name: model.name,
      sizeBytes: model.size ?? 0,
    }));
  }

  /** Downloads a model; `onProgress` gets 0 to 1 once the sizes are known. */
  async pull(
    model: string,
    onProgress: (progress: number) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const response = await this.request('/api/pull', {
      body: { model, stream: true },
      signal,
    });
    const layers = new Map<string, { total: number; completed: number }>();
    let last = '';
    for await (const line of lines<{
      status?: string;
      digest?: string;
      total?: number;
      completed?: number;
    }>(response)) {
      last = line.status ?? last;
      if (line.digest && line.total) {
        layers.set(line.digest, {
          total: line.total,
          completed: line.completed ?? 0,
        });
        let total = 0;
        let completed = 0;
        for (const layer of layers.values()) {
          total += layer.total;
          completed += layer.completed;
        }
        onProgress(total ? completed / total : 0);
      }
    }
    if (last !== 'success') {
      throw new OllamaError(
        `Downloading ${model} did not finish (last status: ${last || 'none'}).`,
        'GENERATION_FAILED',
      );
    }
    onProgress(1);
  }

  async remove(model: string): Promise<void> {
    await this.request('/api/delete', { method: 'DELETE', body: { model } });
  }

  /** One chat answer, streamed: `onText` gets each new piece. */
  async chat(
    request: {
      model: string;
      messages: OllamaMessage[];
      temperature?: number;
      maxOutputTokens?: number;
    },
    onText: (text: string) => void,
    signal: AbortSignal,
  ): Promise<string> {
    const options: Record<string, number> = {};
    if (request.temperature !== undefined) {
      options.temperature = request.temperature;
    }
    if (request.maxOutputTokens !== undefined) {
      options.num_predict = request.maxOutputTokens;
    }
    const response = await this.request('/api/chat', {
      body: {
        model: request.model,
        messages: request.messages,
        stream: true,
        options,
      },
      signal,
    });
    let text = '';
    for await (const line of lines<{ message?: { content?: string } }>(
      response,
    )) {
      const piece = line.message?.content ?? '';
      if (piece) {
        text += piece;
        onText(piece);
      }
    }
    return text;
  }

  /** Starts `ollama serve` in the background and waits until it answers. */
  async start(binary: string, waitMs = 20_000): Promise<void> {
    const child = spawn(binary, ['serve'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => undefined);
    child.unref();
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      if ((await this.version()) !== null) {
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    throw new OllamaError(
      `Ollama did not start at ${this.host}.`,
      'UNAVAILABLE',
    );
  }

  /** Installs Ollama with the system's package manager. Rejects with `INSTALL_FAILED` where that is not possible. */
  async install(): Promise<void> {
    const command = installCommand(this.platform);
    if (!command || (await this.runner(command.file, ['--version'])) === null) {
      throw new OllamaError(
        'Ollama cannot be installed from the app here. Install it from https://ollama.com/download.',
        'INSTALL_FAILED',
      );
    }
    await new Promise<void>((resolve, reject) => {
      const child = spawn(command.file, command.args, {
        stdio: 'ignore',
        windowsHide: true,
      });
      child.on('error', error =>
        reject(
          new OllamaError(
            `Installing Ollama failed: ${error.message}`,
            'INSTALL_FAILED',
          ),
        ),
      );
      child.on('exit', code =>
        code === 0
          ? resolve()
          : reject(
              new OllamaError(
                `Installing Ollama failed (${command.file} exited with ${code}).`,
                'INSTALL_FAILED',
              ),
            ),
      );
    });
  }

  private async request(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      signal?: AbortSignal;
      timeoutMs?: number;
    } = {},
  ): Promise<Response> {
    const signals = [
      init.signal,
      init.timeoutMs ? AbortSignal.timeout(init.timeoutMs) : undefined,
    ].filter((signal): signal is AbortSignal => signal !== undefined);
    let response: Response;
    try {
      response = await this.fetcher(`${this.host.replace(/\/+$/, '')}${path}`, {
        method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
        headers:
          init.body === undefined
            ? undefined
            : { 'Content-Type': 'application/json' },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: signals.length ? AbortSignal.any(signals) : undefined,
      });
    } catch (error) {
      if (init.signal?.aborted) {
        throw error;
      }
      throw new OllamaError(
        `Ollama is not reachable at ${this.host}.`,
        'UNAVAILABLE',
      );
    }
    if (!response.ok) {
      let message = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { error?: string };
        message = body.error ?? message;
      } catch {
        // Not JSON: keep the status line.
      }
      throw new OllamaError(`Ollama: ${message}`, 'GENERATION_FAILED');
    }
    return response;
  }
}

/** The JSON lines of a streamed Ollama response; an `error` line throws. */
export async function* lines<T>(response: Response): AsyncGenerator<T> {
  if (!response.body) {
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const parse = (line: string): T => {
    const value = JSON.parse(line) as T & { error?: string };
    if (value.error) {
      throw new OllamaError(`Ollama: ${value.error}`, 'GENERATION_FAILED');
    }
    return value;
  };
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) {
        yield parse(line);
      }
    }
    if (done) {
      break;
    }
  }
  if (buffer.trim()) {
    yield parse(buffer.trim());
  }
}
