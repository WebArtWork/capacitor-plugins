import { WebPlugin } from '@capacitor/core';

import type {
  BridgeOpenOptions,
  BridgeStatement,
  BridgeValue,
  SqliteBridge,
} from './bridge';
import type { RunResult } from './definitions';
import { getWebOptions } from './web-options';
import type { WorkerRequest, WorkerResponse } from './web-worker-protocol';

/** Runs SQLite (sqlite-wasm) in a worker and forwards the bridge calls to it. */
export class SqliteWeb extends WebPlugin implements SqliteBridge {
  private worker?: Worker;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();

  open(options: BridgeOpenOptions): Promise<{ databaseId: string }> {
    if (options.encryptionKey !== undefined) {
      return Promise.reject(
        createError(
          'Encryption is only available on Android and iOS.',
          'ENCRYPTION_UNAVAILABLE',
        ),
      );
    }
    if (options.directory !== undefined) {
      return Promise.reject(
        createError(
          'directory is not available on the web.',
          'INVALID_ARGUMENT',
        ),
      );
    }
    return this.call('open', { name: options.name });
  }

  close(options: { databaseId: string }): Promise<void> {
    return this.call('close', options);
  }

  execute(options: { databaseId: string; sql: string }): Promise<void> {
    return this.call('execute', options);
  }

  run(options: { databaseId: string } & BridgeStatement): Promise<RunResult> {
    return this.call('run', options);
  }

  query(
    options: { databaseId: string } & BridgeStatement,
  ): Promise<{ columns: string[]; rows: BridgeValue[][] }> {
    return this.call('query', options);
  }

  batch(options: {
    databaseId: string;
    statements: BridgeStatement[];
  }): Promise<{ results: RunResult[] }> {
    return this.call('batch', options);
  }

  async rekey(): Promise<void> {
    throw createError(
      'Encryption is only available on Android and iOS.',
      'ENCRYPTION_UNAVAILABLE',
    );
  }

  deleteDatabase(options: { name: string; directory?: string }): Promise<void> {
    if (options.directory !== undefined) {
      return Promise.reject(
        createError(
          'directory is not available on the web.',
          'INVALID_ARGUMENT',
        ),
      );
    }
    return this.call('deleteDatabase', { name: options.name });
  }

  getSqliteVersion(): Promise<{ version: string }> {
    return this.call('getSqliteVersion', {});
  }

  private call<T>(method: WorkerRequest['method'], args: object): Promise<T> {
    const worker = this.getWorker();
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      const request: WorkerRequest = {
        id,
        method,
        args: args as Record<string, unknown>,
        vfs: getWebOptions().vfs ?? 'opfs-sahpool',
      };
      worker.postMessage(request);
    });
  }

  private getWorker(): Worker {
    if (this.worker) {
      return this.worker;
    }
    const { createWorker } = getWebOptions();
    const worker = createWorker
      ? createWorker()
      : new Worker(new URL('./web-worker.js', import.meta.url), {
          type: 'module',
          name: 'wawjs-sqlite',
        });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      const pending = this.pending.get(response.id);
      if (!pending) {
        return;
      }
      this.pending.delete(response.id);
      if (response.error) {
        pending.reject(
          createError(response.error.message, response.error.code),
        );
      } else {
        pending.resolve(response.result);
      }
    };
    worker.onerror = event => {
      const error = createError(
        `The SQLite worker failed: ${event.message || 'unknown error'}`,
        'UNAVAILABLE',
      );
      this.pending.forEach(pending => pending.reject(error));
      this.pending.clear();
    };
    this.worker = worker;
    return worker;
  }
}

function createError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}
