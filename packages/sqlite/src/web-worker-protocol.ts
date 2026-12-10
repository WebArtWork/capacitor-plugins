export interface WorkerRequest {
  id: number;
  method:
    | 'open'
    | 'close'
    | 'execute'
    | 'run'
    | 'query'
    | 'batch'
    | 'deleteDatabase'
    | 'getSqliteVersion';
  args: Record<string, unknown>;
  vfs: 'opfs-sahpool' | 'opfs';
}

export interface WorkerResponse {
  id: number;
  result?: unknown;
  error?: { message: string; code: string };
}
