import { WebPlugin } from '@capacitor/core';

import type {
  BridgeChatOptions,
  BridgeGenerateOptions,
  LlmBridge,
} from './bridge';
import type { AvailabilityStatus, RuntimeStatus } from './definitions';
import { LlmError } from './errors';

/** The parts of Chrome's Prompt API (`LanguageModel`) this plugin uses. */
interface PromptApi {
  availability(options?: unknown): Promise<string>;
  params?(): Promise<{ defaultTopK?: number } | null>;
  create(options?: {
    initialPrompts?: { role: 'system'; content: string }[];
    temperature?: number;
    topK?: number;
    signal?: AbortSignal;
    monitor?: (monitor: EventTarget) => void;
  }): Promise<PromptSession>;
}

interface PromptSession {
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  promptStreaming(
    input: string,
    options?: { signal?: AbortSignal },
  ): ReadableStream<string>;
  destroy(): void;
}

interface WebChat {
  options: BridgeChatOptions;
  session?: Promise<PromptSession>;
  abort?: AbortController;
}

function promptApi(): PromptApi | undefined {
  return (globalThis as { LanguageModel?: PromptApi }).LanguageModel;
}

/**
 * The browser's own model through Chrome's Prompt API, where the browser has one. Every other browser reports
 * `unavailable`, and apps use a server there.
 */
export class LlmWeb extends WebPlugin implements LlmBridge {
  private readonly chats = new Map<string, WebChat>();

  async getAvailability(): Promise<{ status: AvailabilityStatus }> {
    const api = promptApi();
    if (!api) {
      return { status: 'unavailable' };
    }
    try {
      return { status: statusOf(await api.availability()) };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async downloadModel(): Promise<void> {
    const api = this.api();
    // Creating a session downloads the model; Chrome may require a click on the page (user activation) first.
    const session = await api.create({
      monitor: monitor =>
        monitor.addEventListener('downloadprogress', event => {
          const loaded = (event as Event & { loaded?: number }).loaded ?? 0;
          this.notifyListeners('downloadProgress', { progress: loaded });
        }),
    });
    session.destroy();
    this.notifyListeners('availabilityChange', {
      status: (await this.getAvailability()).status,
    });
  }

  async createChat(options: BridgeChatOptions): Promise<void> {
    this.api();
    if (this.chats.has(options.id)) {
      throw new LlmError(
        `A chat with id "${options.id}" already exists.`,
        'CHAT_ALREADY_EXISTS',
      );
    }
    this.chats.set(options.id, { options });
  }

  async deleteChat(options: { id: string }): Promise<void> {
    const chat = this.chats.get(options.id);
    this.chats.delete(options.id);
    chat?.abort?.abort();
    chat?.session?.then(session => session.destroy()).catch(() => undefined);
  }

  async generate(options: BridgeGenerateOptions): Promise<{ text: string }> {
    const chat = this.chats.get(options.chatId);
    if (!chat) {
      throw new LlmError(
        `There is no chat with id "${options.chatId}".`,
        'CHAT_NOT_FOUND',
      );
    }
    if (chat.abort) {
      throw new LlmError(
        'The chat is still answering.',
        'GENERATION_IN_PROGRESS',
      );
    }
    const abort = new AbortController();
    chat.abort = abort;
    try {
      // The session keeps the conversation; it is made on the first message, with the chat's temperature.
      chat.session ??= this.session(chat.options);
      const session = await chat.session;
      if (!options.stream) {
        return {
          text: await session.prompt(options.prompt, { signal: abort.signal }),
        };
      }
      let text = '';
      const reader = session
        .promptStreaming(options.prompt, { signal: abort.signal })
        .getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        // Chrome sends new text in each chunk; older versions sent the whole answer so far.
        const piece =
          value.startsWith(text) && text ? value.slice(text.length) : value;
        text += piece;
        if (piece) {
          this.notifyListeners('textChunk', {
            chatId: options.chatId,
            text: piece,
          });
        }
      }
      return { text };
    } catch (error) {
      if (abort.signal.aborted) {
        throw new LlmError(
          'The generation was canceled.',
          'GENERATION_CANCELED',
        );
      }
      if (error instanceof LlmError) {
        throw error;
      }
      throw new LlmError(
        error instanceof Error ? error.message : String(error),
        'GENERATION_FAILED',
      );
    } finally {
      chat.abort = undefined;
    }
  }

  async cancelGeneration(options: { chatId: string }): Promise<void> {
    this.chats.get(options.chatId)?.abort?.abort();
  }

  async configureOllama(): Promise<void> {
    throw this.unimplemented('Ollama is only used on Electron.');
  }

  async getRuntime(): Promise<RuntimeStatus> {
    throw this.unimplemented('getRuntime is only available on Electron.');
  }

  async installRuntime(): Promise<RuntimeStatus> {
    throw this.unimplemented('installRuntime is only available on Electron.');
  }

  async removeModel(): Promise<void> {
    throw this.unimplemented('removeModel is only available on Electron.');
  }

  private api(): PromptApi {
    const api = promptApi();
    if (!api) {
      throw new LlmError('This browser has no built-in model.', 'UNAVAILABLE');
    }
    return api;
  }

  private async session(options: BridgeChatOptions): Promise<PromptSession> {
    const api = this.api();
    const initialPrompts = options.instructions
      ? [{ role: 'system' as const, content: options.instructions }]
      : undefined;
    if (options.temperature !== undefined) {
      // The Prompt API takes temperature only together with topK.
      try {
        const topK = (await api.params?.())?.defaultTopK ?? 3;
        return await api.create({
          initialPrompts,
          temperature: options.temperature,
          topK,
        });
      } catch {
        // Some contexts do not allow sampling options: fall back to the defaults.
      }
    }
    return api.create({ initialPrompts });
  }
}

export function statusOf(value: string): AvailabilityStatus {
  switch (value) {
    case 'available':
    case 'readily':
      return 'available';
    case 'downloadable':
    case 'after-download':
      return 'downloadable';
    case 'downloading':
      return 'downloading';
    default:
      return 'unavailable';
  }
}
