import type { PluginListenerHandle } from '@capacitor/core';

/**
 * Where a chat runs.
 *
 * - `device`: the model on this device. Android: Gemini Nano (ML Kit GenAI Prompt API). iOS: Apple's Foundation
 *   Models. Web: the browser's built-in model (Chrome's Prompt API). Electron: Ollama on this computer.
 * - `server`: the OpenAI-compatible server set with `configure({ server })`.
 * - `auto`: on Android, iOS and Electron the device model when it is ready, else the server; on the web the server
 *   when one is set, else the browser's model.
 */
export type Backend = 'auto' | 'device' | 'server';

/**
 * The state of the device model.
 *
 * - `available`: ready to use.
 * - `downloadable`: supported, but the model is not on the device yet: call `downloadModel()`.
 * - `downloading`: the model is being downloaded.
 * - `not-installed`: Electron only: Ollama is not installed; `installRuntime()` installs it.
 * - `not-ready`: supported, but not ready for another reason (Ollama not running, the system still preparing the
 *   model). Try again later.
 * - `not-enabled`: iOS: Apple Intelligence is turned off in Settings.
 * - `device-not-eligible`: iOS: the device cannot run Apple Intelligence.
 * - `unavailable`: not supported here (an Android phone without Gemini Nano, a browser without a built-in model).
 */
export type AvailabilityStatus =
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'not-installed'
  | 'not-ready'
  | 'not-enabled'
  | 'device-not-eligible'
  | 'unavailable';

/**
 * An OpenAI-compatible chat completions server: Ollama, LM Studio, llama.cpp server, vLLM, OpenAI, or the app's own
 * back end. The plugin calls `POST {url}/chat/completions`.
 *
 * Never put a provider's secret key in an app: anyone can read it there. Point `url` at your own back end (which
 * holds the key) and pass the signed-in user's token in `headers`, or at a server that needs no key.
 */
export interface ServerConfig {
  /** The API base, for example `'https://api.example.com/v1'` or `'http://127.0.0.1:11434/v1'`. */
  url: string;
  /** The model name the server expects. Some servers have a default and accept none. */
  model?: string;
  /**
   * Headers for every request, for example `{ Authorization: 'Bearer <user token>' }`. A function is called before
   * each request, so a token can be refreshed.
   */
  headers?:
    | Record<string, string>
    | (() => Record<string, string> | Promise<Record<string, string>>);
}

/** Electron: where Ollama runs and which model chats use. */
export interface OllamaConfig {
  /** Default: `'http://127.0.0.1:11434'`. */
  host?: string;
  /** The Ollama model for chats and `downloadModel()`. Default: `'gemma3:4b'` (about 3.3 GB). */
  model?: string;
}

export interface LlmConfig {
  /** The backend of new chats when `createChat()` names none. Default: `'auto'`. */
  backend?: Backend;
  /** The server for the `server` backend. `null` removes it. */
  server?: ServerConfig | null;
  /** Electron only. */
  ollama?: OllamaConfig;
}

export interface GetAvailabilityResult {
  /** The state of the device model. */
  status: AvailabilityStatus;
  /** Whether a server is set. */
  server: boolean;
  /** Where a chat with `backend: 'auto'` would run now, or `null` when nothing can run it. */
  backend: 'device' | 'server' | null;
}

export interface DownloadModelOptions {
  /** Electron: the Ollama model to download. Default: the configured model. */
  model?: string;
}

export interface CreateChatOptions {
  /** Default: a random id. Creating a chat with an id in use fails with `CHAT_ALREADY_EXISTS`. */
  id?: string;
  /** System instructions for the whole chat, for example `'Answer in Ukrainian, in two sentences.'`. */
  instructions?: string;
  /** Default for every message of the chat. */
  maxOutputTokens?: number;
  /** Default for every message of the chat. From `0` (most predictable) up. */
  temperature?: number;
  /** Default: the `backend` of `configure()`, else `'auto'`. */
  backend?: Backend;
  /** The model on the server, or in Ollama on Electron. Default: the configured model. */
  model?: string;
}

export interface CreateChatResult {
  id: string;
  /** Where the chat runs. */
  backend: 'device' | 'server';
}

export interface DeleteChatOptions {
  id: string;
}

export interface GenerateTextOptions {
  chatId: string;
  prompt: string;
  /** For this message only. */
  maxOutputTokens?: number;
  /** For this message only. */
  temperature?: number;
}

export type StreamTextOptions = GenerateTextOptions;

export interface GenerateTextResult {
  text: string;
}

export type StreamTextResult = GenerateTextResult;

export interface CancelGenerationOptions {
  chatId: string;
}

/** Electron: Ollama on this computer. */
export interface RuntimeStatus {
  name: 'ollama';
  installed: boolean;
  running: boolean;
  version?: string;
  host: string;
  /** The configured model, and whether it is downloaded. */
  model: string;
  modelDownloaded: boolean;
  /** Every downloaded model. */
  models: LocalModel[];
}

export interface LocalModel {
  name: string;
  sizeBytes: number;
}

export interface RemoveModelOptions {
  model: string;
}

export interface TextChunkEvent {
  chatId: string;
  /** The new text, to append to what came before. */
  text: string;
}

export interface DownloadProgressEvent {
  /** From `0` to `1`, when the size is known. */
  progress: number;
  /** Electron: the Ollama model being downloaded. */
  model?: string;
}

export interface AvailabilityChangeEvent {
  status: AvailabilityStatus;
}

/**
 * Error codes of rejected calls (`error.code`).
 *
 * - `UNAVAILABLE`: the chosen backend cannot run (no device model, no server set).
 * - `CHAT_ALREADY_EXISTS`, `CHAT_NOT_FOUND`.
 * - `GENERATION_IN_PROGRESS`: the chat is still answering; one message at a time per chat.
 * - `GENERATION_CANCELED`: `cancelGeneration()` stopped it.
 * - `GENERATION_FAILED`: the model or the server failed (context too long, a safety block, a quota, a network
 *   error). The message says why.
 * - `INSTALL_FAILED`: Electron: Ollama could not be installed.
 * - `UNIMPLEMENTED`: the method does not exist on this platform.
 */
export type LlmErrorCode =
  | 'UNAVAILABLE'
  | 'CHAT_ALREADY_EXISTS'
  | 'CHAT_NOT_FOUND'
  | 'GENERATION_IN_PROGRESS'
  | 'GENERATION_CANCELED'
  | 'GENERATION_FAILED'
  | 'INSTALL_FAILED'
  | 'UNIMPLEMENTED';

/** Language models on every platform: the device's own model, a server, or Ollama on the desktop. */
export interface LlmApi {
  /** Sets the server, the default backend and, on Electron, Ollama. Call it before creating chats. */
  configure(options: LlmConfig): Promise<void>;
  /** Never rejects. */
  getAvailability(): Promise<GetAvailabilityResult>;
  /**
   * Downloads the device model when the status is `downloadable`. Android: Gemini Nano. Web: the browser's model
   * (Chrome may require a click on the page first). Electron: the Ollama model. Progress comes as `downloadProgress`.
   */
  downloadModel(options?: DownloadModelOptions): Promise<void>;
  createChat(options?: CreateChatOptions): Promise<CreateChatResult>;
  /** Cancels a generation in progress and forgets the chat. */
  deleteChat(options: DeleteChatOptions): Promise<void>;
  /** Sends a message and resolves with the whole answer. The chat remembers both. */
  generateText(options: GenerateTextOptions): Promise<GenerateTextResult>;
  /** Like `generateText()`, and the answer also arrives piece by piece as `textChunk` events. */
  streamText(options: StreamTextOptions): Promise<StreamTextResult>;
  /** Stops the answer in progress: its call rejects with `GENERATION_CANCELED`. */
  cancelGeneration(options: CancelGenerationOptions): Promise<void>;
  /** Electron only: Ollama's state and models. */
  getRuntime(): Promise<RuntimeStatus>;
  /**
   * Electron only: installs Ollama (winget on Windows, Homebrew on macOS) and starts it. Call it only after the user
   * agreed in your UI: it installs a program on their computer. Where it cannot install, it opens Ollama's download
   * page and rejects with `INSTALL_FAILED`.
   */
  installRuntime(): Promise<RuntimeStatus>;
  /** Electron only: deletes a downloaded Ollama model. */
  removeModel(options: RemoveModelOptions): Promise<void>;
  addListener(
    eventName: 'textChunk',
    listener: (event: TextChunkEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'downloadProgress',
    listener: (event: DownloadProgressEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'availabilityChange',
    listener: (event: AvailabilityChangeEvent) => void,
  ): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}
