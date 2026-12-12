import { app, shell } from 'electron';

import { Ollama, OllamaError, sameModel } from './ollama';
import type { OllamaMessage } from './ollama';

type Notify = (eventName: string, data: unknown) => void;

interface Chat {
  model?: string;
  maxOutputTokens?: number;
  temperature?: number;
  messages: OllamaMessage[];
  abort?: AbortController;
}

type Status =
  'available' | 'downloadable' | 'downloading' | 'not-installed' | 'not-ready';

function fail(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

/**
 * The Electron implementation for `@capawesome/capacitor-electron`: the device model is Ollama on this computer. It
 * runs in the main process, so the renderer's Content Security Policy and Ollama's allowed origins do not matter.
 */
class WawjsLlm {
  static __capacitorElectronPlugin = {
    name: 'WawjsLlm',
    methods: [
      'getAvailability',
      'downloadModel',
      'createChat',
      'deleteChat',
      'generate',
      'cancelGeneration',
      'configureOllama',
      'getRuntime',
      'installRuntime',
      'removeModel',
    ],
  };

  private readonly ollama = new Ollama();
  private readonly chats = new Map<string, Chat>();
  private readonly notify: Notify;
  private pulling?: AbortController;
  private starting?: Promise<void>;

  constructor(context: { notifyListeners: Notify }) {
    this.notify = (eventName, data) => context.notifyListeners(eventName, data);
  }

  async load(): Promise<void> {
    app.on('will-quit', () => {
      this.pulling?.abort();
      this.chats.forEach(chat => chat.abort?.abort());
    });
  }

  async configureOllama(options: {
    host?: string;
    model?: string;
  }): Promise<void> {
    if (options.host) {
      if (!/^https?:\/\//i.test(options.host)) {
        throw fail(
          'The Ollama host needs an http or https url.',
          'INVALID_ARGUMENT',
        );
      }
      this.ollama.host = options.host;
    }
    if (options.model) {
      this.ollama.model = options.model;
    }
  }

  async getAvailability(): Promise<{ status: Status }> {
    if (this.pulling) {
      return { status: 'downloading' };
    }
    if ((await this.ollama.version()) === null) {
      const binary = await this.ollama.binary();
      if (!binary) {
        return { status: 'not-installed' };
      }
      // Installed but stopped: start it, and say so when it is up.
      this.startInBackground(binary);
      return { status: 'not-ready' };
    }
    const models = await this.ollama.models().catch(() => []);
    return {
      status: models.some(model => sameModel(model.name, this.ollama.model))
        ? 'available'
        : 'downloadable',
    };
  }

  async downloadModel(options: { model?: string }): Promise<void> {
    if (this.pulling) {
      throw fail('A model is already downloading.', 'GENERATION_IN_PROGRESS');
    }
    await this.ensureRunning();
    const model = options.model ?? this.ollama.model;
    const abort = new AbortController();
    this.pulling = abort;
    this.notify('availabilityChange', { status: 'downloading' });
    try {
      let last = -1;
      await this.ollama.pull(
        model,
        progress => {
          // At most one event per tenth of a percent.
          const rounded = Math.floor(progress * 1000) / 1000;
          if (rounded !== last) {
            last = rounded;
            this.notify('downloadProgress', { progress: rounded, model });
          }
        },
        abort.signal,
      );
    } catch (error) {
      throw this.error(error);
    } finally {
      this.pulling = undefined;
      this.notify('availabilityChange', await this.getAvailability());
    }
  }

  async createChat(options: {
    id: string;
    instructions?: string;
    maxOutputTokens?: number;
    temperature?: number;
    model?: string;
  }): Promise<void> {
    if (this.chats.has(options.id)) {
      throw fail(
        `A chat with id "${options.id}" already exists.`,
        'CHAT_ALREADY_EXISTS',
      );
    }
    this.chats.set(options.id, {
      model: options.model,
      maxOutputTokens: options.maxOutputTokens,
      temperature: options.temperature,
      messages: options.instructions
        ? [{ role: 'system', content: options.instructions }]
        : [],
    });
  }

  async deleteChat(options: { id: string }): Promise<void> {
    this.chats.get(options.id)?.abort?.abort();
    this.chats.delete(options.id);
  }

  async generate(options: {
    chatId: string;
    prompt: string;
    maxOutputTokens?: number;
    temperature?: number;
    stream: boolean;
  }): Promise<{ text: string }> {
    const chat = this.chats.get(options.chatId);
    if (!chat) {
      throw fail(
        `There is no chat with id "${options.chatId}".`,
        'CHAT_NOT_FOUND',
      );
    }
    if (chat.abort) {
      throw fail('The chat is still answering.', 'GENERATION_IN_PROGRESS');
    }
    const abort = new AbortController();
    chat.abort = abort;
    try {
      await this.ensureRunning();
      const prompt: OllamaMessage = { role: 'user', content: options.prompt };
      const text = await this.ollama.chat(
        {
          model: chat.model ?? this.ollama.model,
          messages: [...chat.messages, prompt],
          temperature: options.temperature ?? chat.temperature,
          maxOutputTokens: options.maxOutputTokens ?? chat.maxOutputTokens,
        },
        piece => {
          if (options.stream) {
            this.notify('textChunk', { chatId: options.chatId, text: piece });
          }
        },
        abort.signal,
      );
      chat.messages.push(prompt, { role: 'assistant', content: text });
      return { text };
    } catch (error) {
      if (abort.signal.aborted) {
        throw fail('The generation was canceled.', 'GENERATION_CANCELED');
      }
      throw this.error(error);
    } finally {
      chat.abort = undefined;
    }
  }

  async cancelGeneration(options: { chatId: string }): Promise<void> {
    this.chats.get(options.chatId)?.abort?.abort();
  }

  async getRuntime(): Promise<unknown> {
    const version = await this.ollama.version();
    const binary = version === null ? await this.ollama.binary() : 'running';
    const models =
      version === null ? [] : await this.ollama.models().catch(() => []);
    return {
      name: 'ollama',
      installed: version !== null || binary !== null,
      running: version !== null,
      ...(version ? { version } : {}),
      host: this.ollama.host,
      model: this.ollama.model,
      modelDownloaded: models.some(model =>
        sameModel(model.name, this.ollama.model),
      ),
      models,
    };
  }

  async installRuntime(): Promise<unknown> {
    if ((await this.ollama.binary()) === null) {
      try {
        await this.ollama.install();
      } catch (error) {
        if (error instanceof OllamaError && error.code === 'INSTALL_FAILED') {
          await shell.openExternal('https://ollama.com/download');
        }
        throw this.error(error);
      }
    }
    await this.ensureRunning();
    this.notify('availabilityChange', await this.getAvailability());
    return this.getRuntime();
  }

  async removeModel(options: { model: string }): Promise<void> {
    if (!options.model) {
      throw fail('Which model? Pass { model }.', 'INVALID_ARGUMENT');
    }
    try {
      await this.ollama.remove(options.model);
    } catch (error) {
      throw this.error(error);
    }
    this.notify('availabilityChange', await this.getAvailability());
  }

  /** Starts Ollama when it is installed but not running. */
  private async ensureRunning(): Promise<void> {
    if ((await this.ollama.version()) !== null) {
      return;
    }
    const binary = await this.ollama.binary();
    if (!binary) {
      throw fail(
        'Ollama is not installed: call installRuntime() after asking the user.',
        'UNAVAILABLE',
      );
    }
    this.starting ??= this.ollama.start(binary).finally(() => {
      this.starting = undefined;
    });
    await this.starting;
  }

  private startInBackground(binary: string): void {
    if (this.starting) {
      return;
    }
    this.starting = this.ollama
      .start(binary)
      .then(async () =>
        this.notify('availabilityChange', await this.getAvailability()),
      )
      .catch(() => undefined)
      .finally(() => {
        this.starting = undefined;
      });
  }

  private error(error: unknown): Error {
    if (error instanceof OllamaError) {
      return fail(error.message, error.code);
    }
    if (
      error instanceof Error &&
      typeof (error as { code?: unknown }).code === 'string'
    ) {
      return error;
    }
    return fail(
      error instanceof Error ? error.message : String(error),
      'GENERATION_FAILED',
    );
  }
}

export { WawjsLlm };
