import type { RunResult } from './definitions';

/**
 * A value as it crosses to and from the platform: BLOBs travel as base64 in `{ $blob }`, because the Android and
 * iOS bridges only carry JSON. The web implementation also accepts and returns `Uint8Array`.
 */
export type BridgeValue =
  string | number | null | { $blob: string } | Uint8Array;

export interface BridgeStatement {
  sql: string;
  params: BridgeValue[];
}

export interface BridgeOpenOptions {
  name: string;
  directory?: string;
  encryptionKey?: string;
}

/**
 * The methods every platform implements (`WawjsSqlite`). They stay small: migrations, transactions, the call queue
 * and value conversion live in TypeScript, once for all platforms.
 */
export interface SqliteBridge {
  open(options: BridgeOpenOptions): Promise<{ databaseId: string }>;
  close(options: { databaseId: string }): Promise<void>;
  /** Runs one or more statements without parameters. */
  execute(options: { databaseId: string; sql: string }): Promise<void>;
  run(options: { databaseId: string } & BridgeStatement): Promise<RunResult>;
  query(
    options: { databaseId: string } & BridgeStatement,
  ): Promise<{ columns: string[]; rows: BridgeValue[][] }>;
  /** Runs the statements in one transaction; rolls back and rejects when one fails. */
  batch(options: {
    databaseId: string;
    statements: BridgeStatement[];
  }): Promise<{ results: RunResult[] }>;
  /** Changes the encryption key of a database opened with a key (SQLCipher). */
  rekey(options: { databaseId: string; encryptionKey: string }): Promise<void>;
  deleteDatabase(options: { name: string; directory?: string }): Promise<void>;
  getSqliteVersion(): Promise<{ version: string }>;
}
