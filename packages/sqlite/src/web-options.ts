/**
 * Options for the web implementation. Set them with `configureWeb(...)` before the first `Sqlite.open(...)`.
 *
 * @since 9.0.0
 */
export interface SqliteWebOptions {
  /**
   * Where the browser stores databases:
   *
   * - `opfs-sahpool`: the origin private file system through SQLite's SAH pool. Needs no special headers. One
   *   browser tab of the app can use the databases at a time.
   * - `opfs`: the origin private file system, shared by every tab of the app. The page must be served with
   *   `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.
   *
   * The two keep separate files: switching loses access to the databases of the other.
   *
   * @since 9.0.0
   * @default 'opfs-sahpool'
   */
  vfs?: 'opfs-sahpool' | 'opfs';
  /**
   * Creates the worker that runs SQLite, for apps whose bundler cannot bundle the plugin's worker. The worker must
   * run `@wawjs/capacitor-sqlite/dist/esm/web-worker.js`.
   *
   * @since 9.0.0
   */
  createWorker?: () => Worker;
}

let webOptions: SqliteWebOptions = {};

/**
 * Configure the web implementation. Has no effect on Android, iOS and Electron.
 *
 * @since 9.0.0
 */
export function configureWeb(options: SqliteWebOptions): void {
  webOptions = { ...options };
}

export function getWebOptions(): SqliteWebOptions {
  return webOptions;
}
