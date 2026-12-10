import { registerPlugin } from '@capacitor/core';

import type { SqliteBridge } from './bridge';
import { openDatabase } from './database';
import type {
  DatabaseLocation,
  OpenOptions,
  SqliteApi,
  SqliteDatabase,
} from './definitions';

// Android, iOS and Electron (through @capawesome/capacitor-electron) implement `WawjsSqlite` natively; the web
// implementation runs SQLite in a worker.
const bridge = registerPlugin<SqliteBridge>('WawjsSqlite', {
  web: () => import('./web').then(m => new m.SqliteWeb()),
});

export const Sqlite: SqliteApi = {
  open(options: OpenOptions): Promise<SqliteDatabase> {
    return openDatabase(bridge, options);
  },
  async deleteDatabase(options: DatabaseLocation): Promise<void> {
    await bridge.deleteDatabase({
      name: options.name,
      directory: options.directory,
    });
  },
  async getSqliteVersion(): Promise<string> {
    const { version } = await bridge.getSqliteVersion();
    return version;
  },
};

export * from './definitions';
export type { SqliteWebOptions } from './web-options';
export { configureWeb } from './web-options';
