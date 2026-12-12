import type { PluginListenerHandle } from '@capacitor/core';

import type { LlmBridge } from './bridge';
import type {
  AvailabilityStatus,
  Backend,
  CancelGenerationOptions,
  CreateChatOptions,
  CreateChatResult,
  DeleteChatOptions,
  DownloadModelOptions,
  GenerateTextOptions,
  GenerateTextResult,
  GetAvailabilityResult,
  LlmApi,
  LlmConfig,
  RemoveModelOptions,
  RuntimeStatus,
  ServerConfig,
} from './definitions';
import { LlmError, codeOf } from './errors';
import { complete } from './server';
import type { ChatMessage } from './server';

type EventName = 'textChunk' | 'downloadProgress' | 'availabilityChange';
type Listener = (event: never) => void;

interface Chat {
  id: string;
  backend: 'device' | 'server';
  options: CreateChatOptions;
  /** Server chats: the conversation so far, sent with every message. */
  messages: ChatMessage[];
  busy: boolean;
  abort?: AbortController;
}

/**
 * The plugin's public object. Chats on the device model go to the platform (`WawjsLlm`); chats on a server are run
 * here, in JavaScript, the same way on every platform.
 */
export class LlmImplementation implements LlmApi {
  private backend: Backend = 'auto';
  private server?: ServerConfig;
  private readonly chats = new Map<string, Chat>();
  private readonly listeners = new Map<EventName, Set<Listener>>();
  private readonly forwarded = new Set<EventName>();

  constructor(
    private readonly bridge: LlmBridge,
    /** `'web'`, `'android'`, `'ios'` or `'electron'`. */
    private readonly platform: () => string,
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
  ) {}

  async configure(options: LlmConfig): Promise<void> {
    if (options.backend !== undefined) {
      if (!['auto', 'device', 'server'].includes(options.backend)) {
        throw new Error(`Unknown backend "${options.backend}".`);
      }
      this.backend = options.backend;
    }
    if (options.server !== undefined) {
      if (
        options.server !== null &&
        !/^https?:\/\//i.test(options.server.url ?? '')
      ) {
        throw new Error('The server needs an http or https url.');
      }
      this.server = options.server ?? undefined;
    }
    if (options.ollama && this.platform() === 'electron') {
      await this.bridge.configureOllama(options.ollama);
    }
  }

  async getAvailability(): Promise<GetAvailabilityResult> {
    const status = await this.deviceStatus();
    return {
      status,
      server: this.server !== undefined,
      backend: this.choose('auto', status),
    };
  }

  downloadModel(options: DownloadModelOptions = {}): Promise<void> {
    return this.bridge.downloadModel({ model: options.model });
  }

  async createChat(options: CreateChatOptions = {}): Promise<CreateChatResult> {
    const id = options.id ?? randomId();
    if (typeof id !== 'string' || id === '') {
      throw new Error('A chat id must be a non-empty string.');
    }
    if (this.chats.has(id)) {
      throw new LlmError(
        `A chat with id "${id}" already exists.`,
        'CHAT_ALREADY_EXISTS',
      );
    }
    const wanted = options.backend ?? this.backend;
    const status =
      wanted === 'server' ? 'unavailable' : await this.deviceStatus();
    const backend = this.choose(wanted, status);
    if (!backend) {
      throw new LlmError(unavailableMessage(wanted, status), 'UNAVAILABLE');
    }
    const chat: Chat = {
      id,
      backend,
      options: { ...options },
      messages: options.instructions
        ? [{ role: 'system', content: options.instructions }]
        : [],
      busy: false,
    };
    // Taken before the await, so two calls with one id cannot both succeed.
    this.chats.set(id, chat);
    if (backend === 'device') {
      try {
        await this.bridge.createChat({
          id,
          instructions: options.instructions,
          maxOutputTokens: options.maxOutputTokens,
          temperature: options.temperature,
          model: options.model,
        });
      } catch (error) {
        this.chats.delete(id);
        throw error;
      }
    }
    return { id, backend };
  }

  async deleteChat(options: DeleteChatOptions): Promise<void> {
    const chat = this.chats.get(options.id);
    if (!chat) {
      return;
    }
    this.chats.delete(options.id);
    chat.abort?.abort();
    if (chat.backend === 'device') {
      await this.bridge.deleteChat({ id: options.id });
    }
  }

  generateText(options: GenerateTextOptions): Promise<GenerateTextResult> {
    return this.generate(options, false);
  }

  streamText(options: GenerateTextOptions): Promise<GenerateTextResult> {
    return this.generate(options, true);
  }

  async cancelGeneration(options: CancelGenerationOptions): Promise<void> {
    const chat = this.chats.get(options.chatId);
    if (!chat?.busy) {
      return;
    }
    if (chat.backend === 'server') {
      chat.abort?.abort();
    } else {
      await this.bridge.cancelGeneration({ chatId: chat.id });
    }
  }

  getRuntime(): Promise<RuntimeStatus> {
    return this.bridge.getRuntime();
  }

  installRuntime(): Promise<RuntimeStatus> {
    return this.bridge.installRuntime();
  }

  removeModel(options: RemoveModelOptions): Promise<void> {
    return this.bridge.removeModel({ model: options.model });
  }

  async addListener(
    eventName: EventName,
    listener: (event: never) => void,
  ): Promise<PluginListenerHandle> {
    let set = this.listeners.get(eventName);
    if (!set) {
      set = new Set();
      this.listeners.set(eventName, set);
    }
    set.add(listener);
    if (!this.forwarded.has(eventName)) {
      this.forwarded.add(eventName);
      await this.bridge.addListener(eventName as 'textChunk', event =>
        this.emit(eventName, event),
      );
    }
    return {
      remove: async () => {
        this.listeners.get(eventName)?.delete(listener);
      },
    };
  }

  async removeAllListeners(): Promise<void> {
    this.listeners.clear();
  }

  private async generate(
    options: GenerateTextOptions,
    stream: boolean,
  ): Promise<GenerateTextResult> {
    const chat = this.chats.get(options.chatId);
    if (!chat) {
      throw new LlmError(
        `There is no chat with id "${options.chatId}".`,
        'CHAT_NOT_FOUND',
      );
    }
    if (chat.busy) {
      throw new LlmError(
        `Chat "${chat.id}" is still answering the last message.`,
        'GENERATION_IN_PROGRESS',
      );
    }
    if (typeof options.prompt !== 'string' || options.prompt.trim() === '') {
      throw new Error('The prompt is empty.');
    }
    const maxOutputTokens =
      options.maxOutputTokens ?? chat.options.maxOutputTokens;
    const temperature = options.temperature ?? chat.options.temperature;
    chat.busy = true;
    try {
      if (chat.backend === 'device') {
        return await this.bridge.generate({
          chatId: chat.id,
          prompt: options.prompt,
          maxOutputTokens,
          temperature,
          stream,
        });
      }
      const server = this.server;
      if (!server) {
        throw new LlmError(
          'No server is set: call configure({ server }).',
          'UNAVAILABLE',
        );
      }
      const abort = new AbortController();
      chat.abort = abort;
      const prompt: ChatMessage = { role: 'user', content: options.prompt };
      const text = await complete(
        server,
        {
          messages: [...chat.messages, prompt],
          model: chat.options.model,
          maxOutputTokens,
          temperature,
          onText: stream
            ? piece => this.emit('textChunk', { chatId: chat.id, text: piece })
            : undefined,
          signal: abort.signal,
        },
        this.fetcher,
      );
      // Only a finished answer becomes part of the conversation.
      chat.messages.push(prompt, { role: 'assistant', content: text });
      return { text };
    } finally {
      chat.busy = false;
      chat.abort = undefined;
    }
  }

  private async deviceStatus(): Promise<AvailabilityStatus> {
    try {
      return (await this.bridge.getAvailability()).status;
    } catch (error) {
      if (codeOf(error) !== 'UNIMPLEMENTED') {
        console.warn('[Llm] getAvailability failed', error);
      }
      return 'unavailable';
    }
  }

  /**
   * Where a chat runs. The web prefers a server (browsers rarely have a model); Android, iOS and Electron prefer the
   * device, which is free, private and works offline.
   */
  private choose(
    wanted: Backend,
    status: AvailabilityStatus,
  ): 'device' | 'server' | null {
    const device = status === 'available';
    const server = this.server !== undefined;
    switch (wanted) {
      case 'device':
        return device ? 'device' : null;
      case 'server':
        return server ? 'server' : null;
      default:
        if (this.platform() === 'web') {
          return server ? 'server' : device ? 'device' : null;
        }
        return device ? 'device' : server ? 'server' : null;
    }
  }

  private emit(eventName: EventName, event: unknown): void {
    for (const listener of [...(this.listeners.get(eventName) ?? [])]) {
      try {
        listener(event as never);
      } catch (error) {
        console.error(error);
      }
    }
  }
}

function unavailableMessage(
  wanted: Backend,
  status: AvailabilityStatus,
): string {
  if (wanted === 'server') {
    return 'No server is set: call configure({ server }).';
  }
  const device = `The device model is not available (status: ${status}).`;
  return wanted === 'device' ? device : `${device} No server is set either.`;
}

function randomId(): string {
  const crypto = globalThis.crypto;
  if (crypto?.randomUUID) {
    return crypto.randomUUID();
  }
  return `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
