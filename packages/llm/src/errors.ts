import type { LlmErrorCode } from './definitions';

/** An error with a `code`, like the errors Capacitor gives for native rejections. */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly code: LlmErrorCode,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

export function codeOf(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}
