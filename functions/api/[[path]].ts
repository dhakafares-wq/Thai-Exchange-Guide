import { createClient } from '@libsql/client/web';
import { handleApiRequest } from '../lib/api-router.ts';
import { DbClient, Env } from '../lib/types.ts';

interface PagesContext {
  request: Request;
  env: Env;
}

export const onRequest = async (context: PagesContext): Promise<Response> => {
  const { request, env } = context;

  let db: DbClient | null = null;
  if (env.TURSO_DATABASE_URL && env.TURSO_AUTH_TOKEN) {
    const client = createClient({
      url: env.TURSO_DATABASE_URL,
      authToken: env.TURSO_AUTH_TOKEN,
    });
    db = {
      execute: async (stmt) => {
        const res = await client.execute(stmt as Parameters<typeof client.execute>[0]);
        return {
          rows: res.rows as unknown as Record<string, unknown>[],
          rowsAffected: res.rowsAffected,
        };
      },
      batch: async (stmts, mode = 'write') => {
        const results = await client.batch(stmts, mode);
        return results.map((res) => ({
          rows: res.rows as unknown as Record<string, unknown>[],
          rowsAffected: res.rowsAffected,
        }));
      },
    };
  }

  return handleApiRequest(request, env, db, { isLocalPreview: false });
};
