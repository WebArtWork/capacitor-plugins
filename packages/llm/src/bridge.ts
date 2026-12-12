import type { PluginListenerHandle } from '@capacitor/core';

import type {
  AvailabilityChangeEvent,
  AvailabilityStatus,
  DownloadProgressEvent,
  OllamaConfig,
  RuntimeStatus,
  TextChunkEvent,
} from './definitions';

export interface BridgeChatOptions {
  id: string;
  instructions?: string;
  maxOutputTokens?: number;
  temperature?: number;
  /** Electron: the Ollama model. */
  model?: string;
}

export interface BridgeGenerateOptions {
  chatId: string;
  prompt: string;
  maxOutputTokens?: number;
  temperature?: number;
  /** Send `textChunk` events while generating. */
  stream: boolean;
}

/**
 * The device model of each platform (`WawjsLlm`): Android and iOS natively, the browser's model on the web, Ollama
 * in Electron's main process. Chats with the server backend never reach it.
 */
export interface LlmBridge {
  getAvailability(): Promise<{ status: AvailabilityStatus }>;
  downloadModel(options: { model?: string }): Promise<void>;
  createChat(options: BridgeChatOptions): Promise<void>;
  deleteChat(options: { id: string }): Promise<void>;
  generate(options: BridgeGenerateOptions): Promise<{ text: string }>;
  cancelGeneration(options: { chatId: string }): Promise<void>;
  /** Electron only. */
  configureOllama(options: OllamaConfig): Promise<void>;
  getRuntime(): Promise<RuntimeStatus>;
  installRuntime(): Promise<RuntimeStatus>;
  removeModel(options: { model: string }): Promise<void>;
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
}
