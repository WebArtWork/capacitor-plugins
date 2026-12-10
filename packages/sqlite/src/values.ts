import type { BridgeValue } from './bridge';
import type { ColumnValue, SqlValue } from './definitions';
import { ErrorCode } from './definitions';

export function createError(message: string, code: ErrorCode): Error {
  return Object.assign(new Error(message), { code });
}

export function encodeParams(params: SqlValue[] | undefined): BridgeValue[] {
  if (params === undefined) {
    return [];
  }
  if (!Array.isArray(params)) {
    throw createError('params must be an array.', ErrorCode.InvalidArgument);
  }
  return params.map((value, index) => encodeValue(value, index));
}

function encodeValue(value: SqlValue, index: number): BridgeValue {
  if (value === null || typeof value === 'string') {
    return value;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw createError(
        `Parameter ${index + 1} is not a finite number.`,
        ErrorCode.InvalidArgument,
      );
    }
    return value;
  }
  if (value instanceof Uint8Array) {
    return { $blob: toBase64(value) };
  }
  throw createError(
    `Parameter ${index + 1} has an unsupported type. Use a string, number, boolean, null or Uint8Array.`,
    ErrorCode.InvalidArgument,
  );
}

export function decodeValue(value: BridgeValue): ColumnValue {
  if (
    value !== null &&
    typeof value === 'object' &&
    !(value instanceof Uint8Array)
  ) {
    return fromBase64(value.$blob);
  }
  return value;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Quotes a string as an SQL literal. */
export function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}
