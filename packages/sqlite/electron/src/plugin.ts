import { app } from 'electron';

import { NodeSqliteEngine } from './engine';

/**
 * The Electron implementation for `@capawesome/capacitor-electron`. The platform loads `electron/dist/plugin.mjs`,
 * creates the class once in the main process and bridges the methods listed in `__capacitorElectronPlugin`.
 * Needs no dependency on the platform package.
 */
class WawjsSqlite {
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

  private readonly engine = new NodeSqliteEngine(() => app.getPath('userData'));

  async load(): Promise<void> {
    app.on('will-quit', () => this.engine.closeAll());
  }

  open(options: Parameters<NodeSqliteEngine['open']>[0]) {
    return this.engine.open(options);
  }

  close(options: Parameters<NodeSqliteEngine['close']>[0]) {
    return this.engine.close(options);
  }

  execute(options: Parameters<NodeSqliteEngine['execute']>[0]) {
    return this.engine.execute(options);
  }

  run(options: Parameters<NodeSqliteEngine['run']>[0]) {
    return this.engine.run(options);
  }

  query(options: Parameters<NodeSqliteEngine['query']>[0]) {
    return this.engine.query(options);
  }

  batch(options: Parameters<NodeSqliteEngine['batch']>[0]) {
    return this.engine.batch(options);
  }

  rekey() {
    return this.engine.rekey();
  }

  deleteDatabase(options: Parameters<NodeSqliteEngine['deleteDatabase']>[0]) {
    return this.engine.deleteDatabase(options);
  }

  getSqliteVersion() {
    return this.engine.getSqliteVersion();
  }
}

export { WawjsSqlite };
