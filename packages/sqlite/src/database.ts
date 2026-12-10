import type { BridgeStatement, SqliteBridge } from './bridge';
import type {
  Migration,
  OpenOptions,
  Row,
  RunResult,
  SqliteDatabase,
  SqliteTransaction,
  SqlValue,
  Statement,
} from './definitions';
import { ErrorCode } from './definitions';
import { createError, decodeValue, encodeParams, quote } from './values';

/** Runs tasks one after another; a failed task does not stop the ones after it. */
class Queue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.catch(() => undefined);
    return result;
  }
}

class Statements implements SqliteTransaction {
  constructor(
    protected readonly bridge: SqliteBridge,
    protected readonly databaseId: string,
  ) {}

  async execute(sql: string): Promise<void> {
    assertSql(sql);
    await this.bridge.execute({ databaseId: this.databaseId, sql });
  }

  async run(sql: string, params?: SqlValue[]): Promise<RunResult> {
    assertSql(sql);
    return this.bridge.run({
      databaseId: this.databaseId,
      sql,
      params: encodeParams(params),
    });
  }

  async query<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]> {
    assertSql(sql);
    const { columns, rows } = await this.bridge.query({
      databaseId: this.databaseId,
      sql,
      params: encodeParams(params),
    });
    return rows.map(values => {
      const row: Row = {};
      columns.forEach((column, index) => {
        row[column] = decodeValue(values[index]);
      });
      return row as T;
    });
  }
}

export class Database implements SqliteDatabase {
  private readonly queue = new Queue();
  private readonly statements: Statements;
  private open = true;

  constructor(
    private readonly bridge: SqliteBridge,
    private readonly databaseId: string,
    readonly name: string,
    private readonly encrypted: boolean,
  ) {
    this.statements = new Statements(bridge, databaseId);
  }

  execute(sql: string): Promise<void> {
    return this.enqueue(() => this.statements.execute(sql));
  }

  run(sql: string, params?: SqlValue[]): Promise<RunResult> {
    return this.enqueue(() => this.statements.run(sql, params));
  }

  query<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]> {
    return this.enqueue(() => this.statements.query<T>(sql, params));
  }

  batch(statements: Statement[]): Promise<RunResult[]> {
    return this.enqueue(async () => {
      if (!Array.isArray(statements)) {
        throw createError(
          'statements must be an array.',
          ErrorCode.InvalidArgument,
        );
      }
      if (statements.length === 0) {
        return [];
      }
      const encoded: BridgeStatement[] = statements.map(statement => {
        assertSql(statement?.sql);
        return { sql: statement.sql, params: encodeParams(statement.params) };
      });
      const { results } = await this.bridge.batch({
        databaseId: this.databaseId,
        statements: encoded,
      });
      return results;
    });
  }

  transaction<T>(
    callback: (transaction: SqliteTransaction) => Promise<T>,
  ): Promise<T> {
    return this.enqueue(async () => {
      await this.statements.execute('BEGIN IMMEDIATE');
      let result: T;
      try {
        result = await callback(this.statements);
      } catch (error) {
        await this.statements.execute('ROLLBACK').catch(() => undefined);
        throw error;
      }
      await this.statements.execute('COMMIT');
      return result;
    });
  }

  changeEncryptionKey(encryptionKey: string): Promise<void> {
    return this.enqueue(async () => {
      if (!this.encrypted) {
        throw createError(
          'The database was not opened with an encryption key.',
          ErrorCode.InvalidArgument,
        );
      }
      if (typeof encryptionKey !== 'string' || encryptionKey.length === 0) {
        throw createError(
          'encryptionKey must be a non-empty string.',
          ErrorCode.InvalidArgument,
        );
      }
      await this.statements.execute(`PRAGMA rekey = ${quote(encryptionKey)}`);
    });
  }

  getVersion(): Promise<number> {
    return this.enqueue(() => readVersion(this.statements));
  }

  close(): Promise<void> {
    return this.enqueue(async () => {
      this.open = false;
      await this.bridge.close({ databaseId: this.databaseId });
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    return this.queue.run(() => {
      if (!this.open) {
        return Promise.reject(
          createError(
            `The database ${this.name} is closed.`,
            ErrorCode.NotOpen,
          ),
        );
      }
      return task();
    });
  }
}

export async function openDatabase(
  bridge: SqliteBridge,
  options: OpenOptions,
): Promise<Database> {
  if (
    !options ||
    typeof options.name !== 'string' ||
    options.name.length === 0
  ) {
    throw createError('name is required.', ErrorCode.InvalidArgument);
  }
  if (options.name !== ':memory:' && /[\\/]/.test(options.name)) {
    throw createError(
      'name must be a file name. Use directory for the folder.',
      ErrorCode.InvalidArgument,
    );
  }
  if (
    options.encryptionKey !== undefined &&
    (typeof options.encryptionKey !== 'string' || !options.encryptionKey)
  ) {
    throw createError(
      'encryptionKey must be a non-empty string.',
      ErrorCode.InvalidArgument,
    );
  }
  const migrations = validateMigrations(options.migrations ?? []);
  const target =
    options.version ??
    (migrations.length ? migrations[migrations.length - 1].version : undefined);
  if (target !== undefined && !isVersion(target)) {
    throw createError(
      'version must be an integer from 1 to 2147483647.',
      ErrorCode.InvalidArgument,
    );
  }

  const { databaseId } = await bridge.open({
    name: options.name,
    directory: options.directory,
    encryptionKey: options.encryptionKey,
  });
  const statements = new Statements(bridge, databaseId);

  try {
    if (options.foreignKeys !== false) {
      await statements.execute('PRAGMA foreign_keys = ON');
    }
    if (target !== undefined) {
      await migrate(statements, migrations, target, options.readOnly === true);
    }
    if (options.readOnly) {
      await statements.execute('PRAGMA query_only = ON');
    }
  } catch (error) {
    await bridge.close({ databaseId }).catch(() => undefined);
    throw error;
  }

  return new Database(
    bridge,
    databaseId,
    options.name,
    options.encryptionKey !== undefined,
  );
}

async function migrate(
  statements: Statements,
  migrations: Migration[],
  target: number,
  readOnly: boolean,
) {
  const current = await readVersion(statements);
  if (current >= target) {
    return;
  }
  if (readOnly) {
    throw createError(
      `The database is at version ${current} and needs migrations to version ${target}, which a read-only database cannot run.`,
      ErrorCode.InvalidArgument,
    );
  }
  await statements.execute('BEGIN IMMEDIATE');
  try {
    for (const migration of migrations) {
      if (migration.version > current && migration.version <= target) {
        for (const sql of migration.statements) {
          await statements.execute(sql);
        }
      }
    }
    await statements.execute(`PRAGMA user_version = ${target}`);
    await statements.execute('COMMIT');
  } catch (error) {
    await statements.execute('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

async function readVersion(statements: Statements): Promise<number> {
  const [row] = await statements.query<{ user_version: number }>(
    'PRAGMA user_version',
  );
  return Number(row?.user_version ?? 0);
}

function validateMigrations(migrations: Migration[]): Migration[] {
  if (!Array.isArray(migrations)) {
    throw createError(
      'migrations must be an array.',
      ErrorCode.InvalidArgument,
    );
  }
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  sorted.forEach((migration, index) => {
    if (!isVersion(migration?.version)) {
      throw createError(
        'Every migration needs a version from 1 to 2147483647.',
        ErrorCode.InvalidArgument,
      );
    }
    if (index > 0 && sorted[index - 1].version === migration.version) {
      throw createError(
        `Two migrations have version ${migration.version}.`,
        ErrorCode.InvalidArgument,
      );
    }
    if (
      !Array.isArray(migration.statements) ||
      migration.statements.some(sql => typeof sql !== 'string')
    ) {
      throw createError(
        `The statements of migration ${migration.version} must be strings.`,
        ErrorCode.InvalidArgument,
      );
    }
  });
  return sorted;
}

function isVersion(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) >= 1 &&
    (value as number) <= 2147483647
  );
}

function assertSql(sql: unknown): asserts sql is string {
  if (typeof sql !== 'string' || sql.trim().length === 0) {
    throw createError(
      'sql must be a non-empty string.',
      ErrorCode.InvalidArgument,
    );
  }
}
