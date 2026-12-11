import { mkdirSync, rmSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue, SQLOutputValue, StatementSync } from 'node:sqlite';

type BridgeValue = string | number | null | { $blob: string };

interface BridgeStatement {
  sql: string;
  params?: BridgeValue[];
}

interface RunResult {
  changes: number;
  lastInsertRowId: number;
}

/** SQLite on Node's built-in `node:sqlite`, implementing the plugin's bridge contract (see `src/bridge.ts`). */
export class NodeSqliteEngine {
  private readonly databases = new Map<string, DatabaseSync>();
  private nextId = 1;

  /** @param baseDirectory the folder that holds the `sqlite` folder, for example Electron's `userData`. Not `databases`: Chromium deletes `<userData>/databases` (its old WebSQL folder) when Electron starts. */
  constructor(private readonly baseDirectory: () => string) {}

  async open(options: {
    name: string;
    directory?: string;
    encryptionKey?: string;
  }): Promise<{ databaseId: string }> {
    if (options.encryptionKey !== undefined) {
      throw pluginError(
        'Encryption is only available on Android and iOS.',
        'ENCRYPTION_UNAVAILABLE',
      );
    }
    const file = this.resolve(options);
    if (file !== ':memory:') {
      mkdirSync(dirname(file), { recursive: true });
    }
    const database = sqlite(() => new DatabaseSync(file));
    const databaseId = String(this.nextId++);
    this.databases.set(databaseId, database);
    return { databaseId };
  }

  async close(options: { databaseId: string }): Promise<void> {
    const database = this.get(options.databaseId);
    this.databases.delete(options.databaseId);
    sqlite(() => database.close());
  }

  async execute(options: { databaseId: string; sql: string }): Promise<void> {
    const database = this.get(options.databaseId);
    sqlite(() => database.exec(options.sql));
  }

  async run(
    options: { databaseId: string } & BridgeStatement,
  ): Promise<RunResult> {
    return runStatement(this.get(options.databaseId), options);
  }

  async query(
    options: { databaseId: string } & BridgeStatement,
  ): Promise<{ columns: string[]; rows: (BridgeValue | null)[][] }> {
    const database = this.get(options.databaseId);
    return sqlite(() => {
      const statement = database.prepare(options.sql);
      statement.setReadBigInts(true);
      statement.setReturnArrays(true);
      const columns = statement.columns().map(column => column.name);
      const rows = (
        statement.all(
          ...decodeParams(options.params),
        ) as unknown as SQLOutputValue[][]
      ).map(row => row.map(encodeValue));
      return { columns, rows };
    });
  }

  async batch(options: {
    databaseId: string;
    statements: BridgeStatement[];
  }): Promise<{ results: RunResult[] }> {
    const database = this.get(options.databaseId);
    sqlite(() => database.exec('BEGIN IMMEDIATE'));
    try {
      const results = options.statements.map(statement =>
        runStatement(database, statement),
      );
      sqlite(() => database.exec('COMMIT'));
      return { results };
    } catch (error) {
      try {
        database.exec('ROLLBACK');
      } catch {
        // The transaction is already rolled back.
      }
      throw error;
    }
  }

  async rekey(): Promise<void> {
    throw pluginError(
      'Encryption is only available on Android and iOS.',
      'ENCRYPTION_UNAVAILABLE',
    );
  }

  async deleteDatabase(options: {
    name: string;
    directory?: string;
  }): Promise<void> {
    const file = this.resolve(options);
    if (file === ':memory:') {
      return;
    }
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      rmSync(file + suffix, { force: true });
    }
  }

  async getSqliteVersion(): Promise<{ version: string }> {
    const database = new DatabaseSync(':memory:');
    try {
      const row = database
        .prepare('SELECT sqlite_version() AS version')
        .get() as { version: string };
      return { version: row.version };
    } finally {
      database.close();
    }
  }

  /** Closes every database, for example when the app quits. */
  closeAll(): void {
    for (const database of this.databases.values()) {
      try {
        database.close();
      } catch {
        // Already closed.
      }
    }
    this.databases.clear();
  }

  private resolve(options: { name: string; directory?: string }): string {
    if (options.name === ':memory:') {
      return ':memory:';
    }
    if (!options.name || /[\\/]/.test(options.name)) {
      throw pluginError(
        'name must be a file name. Use directory for the folder.',
        'INVALID_ARGUMENT',
      );
    }
    if (options.directory !== undefined && !isAbsolute(options.directory)) {
      throw pluginError(
        'directory must be an absolute path.',
        'INVALID_ARGUMENT',
      );
    }
    return join(
      options.directory ?? join(this.baseDirectory(), 'sqlite'),
      options.name,
    );
  }

  private get(databaseId: string): DatabaseSync {
    const database = this.databases.get(databaseId);
    if (!database) {
      throw pluginError('The database is not open.', 'NOT_OPEN');
    }
    return database;
  }
}

function runStatement(
  database: DatabaseSync,
  statement: BridgeStatement,
): RunResult {
  return sqlite(() => {
    const prepared: StatementSync = database.prepare(statement.sql);
    const result = prepared.run(...decodeParams(statement.params));
    return {
      changes: Number(result.changes),
      lastInsertRowId: Number(result.lastInsertRowid),
    };
  });
}

function decodeParams(params: BridgeValue[] | undefined): SQLInputValue[] {
  return (params ?? []).map(value =>
    value !== null && typeof value === 'object'
      ? new Uint8Array(Buffer.from(value.$blob, 'base64'))
      : value,
  );
}

function encodeValue(value: SQLOutputValue): BridgeValue {
  if (typeof value === 'bigint') {
    return value >= BigInt(Number.MIN_SAFE_INTEGER) &&
      value <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(value)
      : value.toString();
  }
  if (value instanceof Uint8Array) {
    return {
      $blob: Buffer.from(
        value.buffer,
        value.byteOffset,
        value.byteLength,
      ).toString('base64'),
    };
  }
  return value;
}

/** Runs a `node:sqlite` call and turns its errors into the plugin's `SQLITE_ERROR`. */
function sqlite<T>(task: () => T): T {
  try {
    return task();
  } catch (error) {
    if (
      error instanceof Error &&
      (error as { code?: string }).code?.startsWith('ERR_SQLITE')
    ) {
      throw pluginError(error.message, 'SQLITE_ERROR');
    }
    throw error;
  }
}

function pluginError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}
