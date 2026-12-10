import { app } from 'electron';

import { NodeSqliteEngine } from './engine';

/**
 * The Electron implementation for `@capawesome/capacitor-electron`. The platform loads `electron/dist/plugin.mjs`,
 * creates the class once in the main process and bridges the methods listed in `__capacitorElectronPlugin`.
 * Needs no dependency on the platform package.
 */
class WawjsSqlite extends NodeSqliteEngine {
  static __capacitorElectronPlugin = {
    name: 'WawjsSqlite',
    methods: [
      'open',
      'close',
      'execute',
      'run',
      'query',
      'batch',
      'rekey',
      'deleteDatabase',
      'getSqliteVersion',
    ],
  };

  constructor() {
    super(() => app.getPath('userData'));
  }

  async load(): Promise<void> {
    app.on('will-quit', () => this.closeAll());
  }
}

export { WawjsSqlite };
