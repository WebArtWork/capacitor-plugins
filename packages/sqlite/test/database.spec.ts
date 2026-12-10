import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { NodeSqliteEngine } from '../electron/src/engine';
import type { SqliteBridge } from '../src/bridge';
import { openDatabase } from '../src/database';
import { ErrorCode } from '../src/definitions';

let folder: string;
let engine: NodeSqliteEngine;
let bridge: SqliteBridge;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'wawjs-sqlite-'));
  engine = new NodeSqliteEngine(() => folder);
  bridge = engine as unknown as SqliteBridge;
});

afterEach(() => {
  engine.closeAll();
  rmSync(folder, { recursive: true, force: true });
});

const migrations = [
  {
    version: 1,
    statements: [
      'CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, avatar BLOB)',
    ],
  },
  {
    version: 2,
    statements: [
      'ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1',
    ],
  },
];

describe('open', () => {
  it('creates the file in the databases folder and runs the migrations', async () => {
    const db = await openDatabase(bridge, { name: 'app.db', migrations });
    expect(await db.getVersion()).toBe(2);
    expect(existsSync(join(folder, 'databases', 'app.db'))).toBe(true);
    await db.close();
  });

  it('runs only the migrations the database needs', async () => {
    const first = await openDatabase(bridge, {
      name: 'app.db',
      migrations: [migrations[0]],
    });
    await first.run('INSERT INTO users (name) VALUES (?)', ['Ann']);
    await first.close();

    const second = await openDatabase(bridge, { name: 'app.db', migrations });
    expect(await second.query('SELECT name, active FROM users')).toEqual([
      { name: 'Ann', active: 1 },
    ]);
    expect(await second.getVersion()).toBe(2);
  });

  it('keeps the previous version when a migration fails', async () => {
    const first = await openDatabase(bridge, {
      name: 'app.db',
      migrations: [migrations[0]],
    });
    await first.close();
    await expect(
      openDatabase(bridge, {
        name: 'app.db',
        migrations: [
          ...migrations,
          { version: 3, statements: ['CREATE TABLE broken ('] },
        ],
      }),
    ).rejects.toMatchObject({ code: ErrorCode.SqliteError });

    const again = await openDatabase(bridge, { name: 'app.db' });
    expect(await again.getVersion()).toBe(1);
    expect(
      await again.query(
        "SELECT name FROM pragma_table_info('users') WHERE name = 'active'",
      ),
    ).toEqual([]);
  });

  it('rejects invalid options', async () => {
    await expect(openDatabase(bridge, { name: '' })).rejects.toMatchObject({
      code: ErrorCode.InvalidArgument,
    });
    await expect(
      openDatabase(bridge, { name: '../x.db' }),
    ).rejects.toMatchObject({
      code: ErrorCode.InvalidArgument,
    });
    await expect(
      openDatabase(bridge, {
        name: 'a.db',
        migrations: [migrations[0], migrations[0]],
      }),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidArgument });
    await expect(
      openDatabase(bridge, { name: 'a.db', directory: 'relative' }),
    ).rejects.toMatchObject({
      code: ErrorCode.InvalidArgument,
    });
  });

  it('rejects an encryption key', async () => {
    await expect(
      openDatabase(bridge, { name: 'a.db', encryptionKey: 'secret' }),
    ).rejects.toMatchObject({
      code: ErrorCode.EncryptionUnavailable,
    });
  });

  it('opens a file in another directory', async () => {
    const db = await openDatabase(bridge, {
      name: 'other.db',
      directory: join(folder, 'elsewhere'),
    });
    await db.execute('CREATE TABLE t (a)');
    expect(existsSync(join(folder, 'elsewhere', 'other.db'))).toBe(true);
  });

  it('opens read-only and refuses writes', async () => {
    const first = await openDatabase(bridge, { name: 'app.db', migrations });
    await first.close();
    const db = await openDatabase(bridge, {
      name: 'app.db',
      readOnly: true,
      migrations,
    });
    await expect(
      db.run('INSERT INTO users (name) VALUES (?)', ['x']),
    ).rejects.toMatchObject({
      code: ErrorCode.SqliteError,
    });
  });

  it('refuses a read-only open that needs a migration', async () => {
    await expect(
      openDatabase(bridge, { name: 'app.db', readOnly: true, migrations }),
    ).rejects.toMatchObject({
      code: ErrorCode.InvalidArgument,
    });
  });

  it('enforces foreign keys by default', async () => {
    const db = await openDatabase(bridge, { name: ':memory:' });
    await db.execute(
      'CREATE TABLE a (id INTEGER PRIMARY KEY); CREATE TABLE b (a INTEGER REFERENCES a(id));',
    );
    await expect(db.run('INSERT INTO b VALUES (1)')).rejects.toMatchObject({
      code: ErrorCode.SqliteError,
    });
  });
});

describe('statements', () => {
  it('runs, queries and converts values', async () => {
    const db = await openDatabase(bridge, { name: ':memory:', migrations });
    const avatar = new Uint8Array([0, 1, 254, 255]);
    const result = await db.run(
      'INSERT INTO users (name, avatar, active) VALUES (?, ?, ?)',
      ['Ann', avatar, false],
    );
    expect(result).toEqual({ changes: 1, lastInsertRowId: 1 });

    const [row] = await db.query<{
      id: number;
      name: string;
      avatar: Uint8Array;
      active: number;
    }>('SELECT * FROM users');
    expect(row.id).toBe(1);
    expect(row.name).toBe('Ann');
    expect(row.active).toBe(0);
    expect(Array.from(row.avatar)).toEqual([0, 1, 254, 255]);

    expect(
      await db.query(
        'SELECT 9007199254740993 AS big, 1.5 AS real, NULL AS empty',
      ),
    ).toEqual([{ big: '9007199254740993', real: 1.5, empty: null }]);
  });

  it('rejects unsupported parameters', async () => {
    const db = await openDatabase(bridge, { name: ':memory:' });
    await expect(db.query('SELECT ?', [NaN])).rejects.toMatchObject({
      code: ErrorCode.InvalidArgument,
    });
    await expect(db.query('SELECT ?', [{} as never])).rejects.toMatchObject({
      code: ErrorCode.InvalidArgument,
    });
    await expect(db.query('  ')).rejects.toMatchObject({
      code: ErrorCode.InvalidArgument,
    });
  });

  it('runs a batch atomically', async () => {
    const db = await openDatabase(bridge, { name: ':memory:', migrations });
    const results = await db.batch([
      { sql: 'INSERT INTO users (name) VALUES (?)', params: ['a'] },
      { sql: 'INSERT INTO users (name) VALUES (?)', params: ['b'] },
    ]);
    expect(results.map(r => r.lastInsertRowId)).toEqual([1, 2]);

    await expect(
      db.batch([
        { sql: 'INSERT INTO users (name) VALUES (?)', params: ['c'] },
        { sql: 'INSERT INTO users (name) VALUES (?)', params: [null] },
      ]),
    ).rejects.toMatchObject({ code: ErrorCode.SqliteError });
    expect(await db.query('SELECT count(*) AS n FROM users')).toEqual([
      { n: 2 },
    ]);
  });

  it('commits and rolls back transactions', async () => {
    const db = await openDatabase(bridge, { name: ':memory:', migrations });
    const id = await db.transaction(async tx => {
      const { lastInsertRowId } = await tx.run(
        'INSERT INTO users (name) VALUES (?)',
        ['a'],
      );
      return lastInsertRowId;
    });
    expect(id).toBe(1);

    await expect(
      db.transaction(async tx => {
        await tx.run('INSERT INTO users (name) VALUES (?)', ['b']);
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await db.query('SELECT name FROM users')).toEqual([{ name: 'a' }]);
  });

  it('keeps calls in order and waits for a transaction', async () => {
    const db = await openDatabase(bridge, { name: ':memory:', migrations });
    const order: string[] = [];
    const tx = db.transaction(async t => {
      await t.run('INSERT INTO users (name) VALUES (?)', ['in']);
      order.push('tx');
    });
    const after = db.query('SELECT count(*) AS n FROM users').then(rows => {
      order.push('query');
      return rows;
    });
    await Promise.all([tx, after]);
    expect(order).toEqual(['tx', 'query']);
    expect(await after).toEqual([{ n: 1 }]);
  });

  it('rejects calls after close', async () => {
    const db = await openDatabase(bridge, { name: ':memory:' });
    await db.close();
    await expect(db.query('SELECT 1')).rejects.toMatchObject({
      code: ErrorCode.NotOpen,
    });
  });

  it('refuses changeEncryptionKey on a plain database', async () => {
    const db = await openDatabase(bridge, { name: ':memory:' });
    await expect(db.changeEncryptionKey('k')).rejects.toMatchObject({
      code: ErrorCode.InvalidArgument,
    });
  });
});

describe('engine', () => {
  it('deletes a database', async () => {
    const db = await openDatabase(bridge, { name: 'gone.db' });
    await db.execute('CREATE TABLE t (a)');
    await db.close();
    await engine.deleteDatabase({ name: 'gone.db' });
    expect(existsSync(join(folder, 'databases', 'gone.db'))).toBe(false);
    await engine.deleteDatabase({ name: 'gone.db' });
  });

  it('reports the SQLite version', async () => {
    expect((await engine.getSqliteVersion()).version).toMatch(/^3\.\d+\.\d+$/);
  });
});
