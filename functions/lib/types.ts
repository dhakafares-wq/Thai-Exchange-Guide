export interface DbStatement {
  sql: string;
  args?: (string | number | null)[];
}

export interface DbResult {
  rows: Record<string, unknown>[];
  rowsAffected: number;
}

export interface DbClient {
  execute(stmt: DbStatement | string): Promise<DbResult>;
  batch(stmts: DbStatement[], mode?: 'write' | 'read' | 'deferred'): Promise<DbResult[]>;
}

export interface R2BucketBinding {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string | Blob,
    options?: {
      httpMetadata?: {
        contentType?: string;
        cacheControl?: string;
      };
    }
  ): Promise<unknown>;
}

export interface Env {
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
  FX_API_KEY?: string;
  R2_PUBLIC_URL?: string;
  IMAGES_BUCKET?: R2BucketBinding;
  ADMIN_PASSWORD?: string;
}

export interface RuntimeOptions {
  isLocalPreview?: boolean;
  fetchFn?: typeof fetch;
}
