/**
 * Open and manage SQLite databases.
 *
 * @since 9.0.0
 */
export interface SqliteApi {
  /**
   * Open a database, create it when it does not exist and run the migrations it needs.
   *
   * Migrations run in one transaction: when one fails, the database stays at its previous version and the call
   * rejects.
   *
   * @since 9.0.0
   */
  open(options: OpenOptions): Promise<SqliteDatabase>;
  /**
   * Delete a database file. Close the database first.
   *
   * Resolves when the file does not exist.
   *
   * @since 9.0.0
   */
  deleteDatabase(options: DatabaseLocation): Promise<void>;
  /**
   * The version of the SQLite library the platform uses, for example `3.53.0`.
   *
   * @since 9.0.0
   */
  getSqliteVersion(): Promise<string>;
}

/**
 * An open database. Calls on one database run one after another, in the order they were made.
 *
 * @since 9.0.0
 */
export interface SqliteDatabase {
  /**
   * The name the database was opened with.
   *
   * @since 9.0.0
   */
  readonly name: string;
  /**
   * Run one or more statements without parameters, for example a schema.
   *
   * @since 9.0.0
   * @example await db.execute('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT); CREATE INDEX users_name ON users (name);')
   */
  execute(sql: string): Promise<void>;
  /**
   * Run one statement that changes data (`INSERT`, `UPDATE`, `DELETE`, ...).
   *
   * @since 9.0.0
   * @example const { lastInsertRowId } = await db.run('INSERT INTO users (name) VALUES (?)', ['Ann'])
   */
  run(sql: string, params?: SqlValue[]): Promise<RunResult>;
  /**
   * Run one statement that returns rows (`SELECT`, or `PRAGMA` and `RETURNING` statements).
   *
   * Each row is an object keyed by column name.
   *
   * @since 9.0.0
   * @example const users = await db.query<{ id: number; name: string }>('SELECT * FROM users WHERE name = ?', ['Ann'])
   */
  query<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /**
   * Run several statements in one transaction and one call to the platform. Faster than calling `run(...)` for
   * each statement. When one fails, none of the changes are kept.
   *
   * @since 9.0.0
   */
  batch(statements: Statement[]): Promise<RunResult[]>;
  /**
   * Run `callback` in a transaction. The transaction commits when the callback resolves and rolls back when it
   * throws. Other calls on the database wait until the transaction ends.
   *
   * Use the `transaction` object passed to the callback for the statements of the transaction: calling the
   * database itself from inside the callback waits for the transaction to end and never resolves.
   *
   * @since 9.0.0
   */
  transaction<T>(
    callback: (transaction: SqliteTransaction) => Promise<T>,
  ): Promise<T>;
  /**
   * Change the encryption key of a database opened with `encryptionKey`.
   *
   * Available where `encryptionKey` is (see `OpenOptions.encryptionKey`). Keep the old key until this resolves.
   *
   * @since 9.0.0
   */
  changeEncryptionKey(encryptionKey: string): Promise<void>;
  /**
   * The schema version of the database (`PRAGMA user_version`).
   *
   * @since 9.0.0
   */
  getVersion(): Promise<number>;
  /**
   * Close the database. Calls made after `close()` reject with `NOT_OPEN`.
   *
   * @since 9.0.0
   */
  close(): Promise<void>;
}

/**
 * The statements of a transaction. See `SqliteDatabase.transaction(...)`.
 *
 * @since 9.0.0
 */
export interface SqliteTransaction {
  /**
   * See `SqliteDatabase.execute(...)`.
   *
   * @since 9.0.0
   */
  execute(sql: string): Promise<void>;
  /**
   * See `SqliteDatabase.run(...)`.
   *
   * @since 9.0.0
   */
  run(sql: string, params?: SqlValue[]): Promise<RunResult>;
  /**
   * See `SqliteDatabase.query(...)`.
   *
   * @since 9.0.0
   */
  query<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]>;
}

/**
 * Where a database is stored.
 *
 * @since 9.0.0
 */
export interface DatabaseLocation {
  /**
   * The file name of the database, for example `app.db`. Use `:memory:` for a database that only lives in memory
   * until it is closed.
   *
   * The file is stored in the platform's database folder:
   *
   * - Android: the app's `databases` folder.
   * - iOS: `Library/Application Support/databases`.
   * - Electron: the `databases` folder in the app's `userData` folder.
   * - Web: the origin private file system (OPFS) of the browser.
   *
   * @since 9.0.0
   * @example 'app.db'
   */
  name: string;
  /**
   * An absolute path to the database file, to open a database outside the platform's database folder, for example
   * one created by another library. Overrides the folder, not the `name`.
   *
   * Only available on Android, iOS and Electron.
   *
   * @since 9.0.0
   */
  directory?: string;
}

/**
 * @since 9.0.0
 */
export interface OpenOptions extends DatabaseLocation {
  /**
   * The schema version the app needs. Migrations with a higher version than the database's version, up to this
   * one, run when the database opens.
   *
   * @since 9.0.0
   * @default The highest version in `migrations`, or no version management without migrations.
   */
  version?: number;
  /**
   * The migrations of the database, one per schema version.
   *
   * @since 9.0.0
   */
  migrations?: Migration[];
  /**
   * Encrypt the database with this key (SQLCipher). An existing database opens only with the key it was created
   * with. Keep the key in secure storage: without it the data cannot be read.
   *
   * Available on iOS, and on Android after adding SQLCipher to the app (see the README). The web, Electron and
   * Android builds without SQLCipher reject with `ENCRYPTION_UNAVAILABLE`.
   *
   * @since 9.0.0
   */
  encryptionKey?: string;
  /**
   * Open the database for reading only. Statements that change data reject. Rejects when the database needs a
   * migration.
   *
   * @since 9.0.0
   * @default false
   */
  readOnly?: boolean;
  /**
   * Enforce foreign keys (`PRAGMA foreign_keys = ON`).
   *
   * @since 9.0.0
   * @default true
   */
  foreignKeys?: boolean;
}

/**
 * @since 9.0.0
 */
export interface Migration {
  /**
   * The schema version this migration brings the database to. Versions start at 1.
   *
   * @since 9.0.0
   */
  version: number;
  /**
   * The statements of the migration, run in order.
   *
   * @since 9.0.0
   */
  statements: string[];
}

/**
 * @since 9.0.0
 */
export interface Statement {
  /**
   * The SQL of the statement, with `?` for each parameter.
   *
   * @since 9.0.0
   */
  sql: string;
  /**
   * The parameters of the statement.
   *
   * @since 9.0.0
   */
  params?: SqlValue[];
}

/**
 * @since 9.0.0
 */
export interface RunResult {
  /**
   * The number of rows the statement inserted, updated or deleted.
   *
   * @since 9.0.0
   */
  changes: number;
  /**
   * The row ID of the last inserted row of the database connection.
   *
   * @since 9.0.0
   */
  lastInsertRowId: number;
}

/**
 * A value to bind to a `?` parameter. `true` and `false` are stored as `1` and `0`, `Uint8Array` as a BLOB.
 *
 * @since 9.0.0
 */
export type SqlValue = string | number | boolean | null | Uint8Array;

/**
 * A value read from a column: `null`, a number (`INTEGER` and `REAL`), a string (`TEXT`) or a `Uint8Array`
 * (`BLOB`). Integers outside JavaScript's safe range (±2^53) are returned as strings, so they keep their exact
 * value.
 *
 * @since 9.0.0
 */
export type ColumnValue = string | number | null | Uint8Array;

/**
 * A row, keyed by column name.
 *
 * @since 9.0.0
 */
export type Row = Record<string, ColumnValue>;

/**
 * The `code` of a rejected call.
 *
 * @since 9.0.0
 */
export enum ErrorCode {
  /**
   * SQLite rejected the statement. The message is SQLite's error message.
   *
   * @since 9.0.0
   */
  SqliteError = 'SQLITE_ERROR',
  /**
   * The database is closed.
   *
   * @since 9.0.0
   */
  NotOpen = 'NOT_OPEN',
  /**
   * An option or parameter is missing or invalid.
   *
   * @since 9.0.0
   */
  InvalidArgument = 'INVALID_ARGUMENT',
  /**
   * `encryptionKey` was given, but the platform or the app build has no SQLCipher.
   *
   * @since 9.0.0
   */
  EncryptionUnavailable = 'ENCRYPTION_UNAVAILABLE',
}
