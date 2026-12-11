import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type {
  Database,
  SAHPoolUtil,
  Sqlite3Static,
  SqlValue,
} from '@sqlite.org/sqlite-wasm';

import type { WorkerRequest, WorkerResponse } from './web-worker-protocol';

type WorkerValue = string | number | null | { $blob: string } | Uint8Array;
type WorkerStatement = { sql: string; params?: WorkerValue[] };

interface WorkerScope {
  postMessage(message: WorkerResponse): void;
  onmessage: ((event: { data: WorkerRequest }) => void) | null;
}

const scope = self as unknown as WorkerScope;

interface Engine {
  sqlite3: Sqlite3Static;
  pool?: SAHPoolUtil;
  vfs: WorkerRequest['vfs'];
}

let engine: Promise<Engine> | undefined;
const databases = new Map<string, Database>();
let nextId = 1;
// Requests run one at a time, in the order they arrive.
let tail: Promise<unknown> = Promise.resolve();

scope.onmessage = event => {
  const request = event.data;
  tail = tail.then(() => handle(request));
};

async function handle(request: WorkerRequest): Promise<void> {
  try {
    const result = await dispatch(request);
    scope.postMessage({ id: request.id, result });
  } catch (error) {
    scope.postMessage({ id: request.id, error: toError(error) });
  }
}

async function dispatch(request: WorkerRequest): Promise<unknown> {
  const { sqlite3, pool, vfs } = await getEngine(request.vfs);
  const args = request.args;
  switch (request.method) {
    case 'open': {
      const name = String(args.name);
      let database: Database;
      if (name === ':memory:') {
        database = new sqlite3.oo1.DB(':memory:', 'c');
      } else if (pool) {
        // Each database needs a file for itself and one for its journal.
        await pool.reserveMinimumCapacity((databases.size + 1) * 2 + 2);
        database = new pool.OpfsSAHPoolDb(`/${name}`);
      } else if (vfs === 'opfs') {
        if (!sqlite3.oo1.OpfsDb) {
          throw pluginError(
            "The 'opfs' storage needs the Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy headers. Serve them or use 'opfs-sahpool'.",
            'UNAVAILABLE',
          );
        }
        database = new sqlite3.oo1.OpfsDb(`/${name}`, 'c');
      } else {
        throw pluginError(
          'No storage is available for the database.',
          'UNAVAILABLE',
        );
      }
      const databaseId = String(nextId++);
      databases.set(databaseId, database);
      return { databaseId };
    }
    case 'close': {
      const id = String(args.databaseId);
      const database = get(id);
      databases.delete(id);
      database.close();
      return undefined;
    }
    case 'execute':
      get(String(args.databaseId)).exec(String(args.sql));
      return undefined;
    case 'run':
      return runStatement(
        get(String(args.databaseId)),
        args as unknown as WorkerStatement,
      );
    case 'query':
      return query(
        get(String(args.databaseId)),
        args as unknown as WorkerStatement,
      );
    case 'batch': {
      const database = get(String(args.databaseId));
      const statements = args.statements as WorkerStatement[];
      database.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(statement =>
          runStatement(database, statement),
        );
        database.exec('COMMIT');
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
    case 'deleteDatabase': {
      const name = String(args.name);
      if (name === ':memory:') {
        return undefined;
      }
      if (pool) {
        pool.unlink(`/${name}`);
      } else {
        const root = await navigator.storage.getDirectory();
        for (const file of [name, `${name}-journal`, `${name}-wal`]) {
          await root.removeEntry(file).catch(() => undefined);
        }
      }
      return undefined;
    }
    case 'getSqliteVersion':
      return { version: sqlite3.version.libVersion };
    default:
      throw pluginError(
        `Unknown method ${String(request.method)}.`,
        'INVALID_ARGUMENT',
      );
  }
}

function getEngine(vfs: WorkerRequest['vfs']): Promise<Engine> {
  if (!engine) {
    engine = (async () => {
      const sqlite3 = await sqlite3InitModule();
      const pool =
        vfs === 'opfs-sahpool'
          ? await sqlite3.installOpfsSAHPoolVfs({})
          : undefined;
      return { sqlite3, pool, vfs };
    })();
    engine.catch(() => {
      // Let the next request try again.
      engine = undefined;
    });
  }
  return engine;
}

function runStatement(
  database: Database,
  statement: WorkerStatement,
): { changes: number; lastInsertRowId: number } {
  const prepared = database.prepare(statement.sql);
  try {
    const params = decodeParams(statement.params);
    if (params.length > 0) {
      prepared.bind(params);
    }
    prepared.step();
  } finally {
    prepared.finalize();
  }
  return {
    changes: Number(database.changes()),
    lastInsertRowId: Number(
      database.selectValue('SELECT last_insert_rowid()') ?? 0,
    ),
  };
}

function query(
  database: Database,
  statement: WorkerStatement,
): { columns: string[]; rows: WorkerValue[][] } {
  const prepared = database.prepare(statement.sql);
  try {
    const params = decodeParams(statement.params);
    if (params.length > 0) {
      prepared.bind(params);
    }
    const columns = prepared.getColumnNames();
    const rows: WorkerValue[][] = [];
    while (prepared.step()) {
      rows.push((prepared.get([]) as SqlValue[]).map(encodeValue));
    }
    return { columns, rows };
  } finally {
    prepared.finalize();
  }
}

function decodeParams(params: WorkerValue[] | undefined): SqlValue[] {
  return (params ?? []).map(value => {
    if (
      value !== null &&
      typeof value === 'object' &&
      !(value instanceof Uint8Array)
    ) {
      const binary = atob(value.$blob);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
    return value;
  });
}

function encodeValue(value: SqlValue): WorkerValue {
  if (typeof value === 'bigint') {
    return value >= BigInt(Number.MIN_SAFE_INTEGER) &&
      value <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(value)
      : value.toString();
  }
  if (value instanceof Uint8Array) {
    return value;
  }
  if (value instanceof ArrayBuffer || value instanceof Int8Array) {
    return new Uint8Array(value instanceof ArrayBuffer ? value : value.buffer);
  }
  return value;
}

function get(databaseId: string): Database {
  const database = databases.get(databaseId);
  if (!database) {
    throw pluginError('The database is not open.', 'NOT_OPEN');
  }
  return database;
}

function pluginError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

function toError(error: unknown): { message: string; code: string } {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') {
      return { message: error.message, code };
    }
    // SQLite3Error and other errors thrown by sqlite-wasm.
    return { message: error.message, code: 'SQLITE_ERROR' };
  }
  return { message: String(error), code: 'SQLITE_ERROR' };
}
