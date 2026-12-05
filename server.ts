import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createClient } from '@libsql/client';
import { createServer as createViteServer } from 'vite';
import { handleApiRequest, runSchemaSync } from './functions/lib/api-router.ts';
import { DbClient, Env } from './functions/lib/types.ts';
import { seedPreviewDatabase } from './server/preview-seed.ts';

async function initDatabase(env: Env): Promise<{ db: DbClient; isLocalPreview: boolean }> {
  const hasTurso = Boolean(env.TURSO_DATABASE_URL && env.TURSO_AUTH_TOKEN);
  const client = hasTurso
    ? createClient({
        url: env.TURSO_DATABASE_URL!,
        authToken: env.TURSO_AUTH_TOKEN!,
      })
    : createClient({
        url: 'file:preview-local.db',
      });

  const db: DbClient = {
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

  if (hasTurso) {
    await runSchemaSync(db);
  } else {
    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), 'migrations/0001_initial.sql'),
      'utf8'
    );
    await client.executeMultiple(migrationSql);
    try {
      await client.execute(`ALTER TABLE branches ADD COLUMN cashier_pin TEXT NOT NULL DEFAULT ''`);
    } catch {
      // Already present
    }
    await seedPreviewDatabase(db);
    // Ensure preview branches have default cashier PINs if upgraded from an earlier local DB
    const pinUpdates = [
      ['branch-silom', '1111'],
      ['branch-asok', '2222'],
      ['branch-phuket', '3333'],
      ['branch-pattaya', '4444'],
    ];
    for (const [id, pin] of pinUpdates) {
      await client.execute({
        sql: `UPDATE branches SET cashier_pin = ? WHERE id = ? AND cashier_pin = ''`,
        args: [pin, id],
      });
    }
    // Upgrade local preview redemptions table if it still carries the legacy staff_assignments FK
    const fkList = await client.execute(`PRAGMA foreign_key_list(redemptions)`);
    const hasStaffFk = fkList.rows.some((r) => String(r.table) === 'staff_assignments');
    if (hasStaffFk) {
      await client.executeMultiple(`
        PRAGMA foreign_keys = OFF;
        CREATE TABLE redemptions_new (
          id TEXT PRIMARY KEY,
          issued_coupon_id TEXT NOT NULL UNIQUE,
          branch_id TEXT NOT NULL,
          staff_id TEXT NOT NULL DEFAULT '',
          redeemed_at TEXT NOT NULL,
          notes TEXT NOT NULL DEFAULT '',
          FOREIGN KEY (issued_coupon_id) REFERENCES issued_coupons(id) ON DELETE CASCADE,
          FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
        );
        INSERT INTO redemptions_new SELECT * FROM redemptions;
        DROP TABLE redemptions;
        ALTER TABLE redemptions_new RENAME TO redemptions;
        PRAGMA foreign_keys = ON;
      `);
    }
  }

  return { db, isLocalPreview: !hasTurso };
}

async function startServer() {
  const app = express();
  const env: Env = {
    TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,
    FX_API_KEY: process.env.FX_API_KEY,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  };

  const { db, isLocalPreview } = await initDatabase(env);

  app.use('/api', express.raw({ type: '*/*', limit: '2mb' }), async (req, res) => {
    try {
      const protocol = req.protocol || 'http';
      const host = req.get('host') || 'localhost:3000';
      const fullUrl = `${protocol}://${host}${req.originalUrl}`;

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }

      const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
      const bodyBuffer = hasBody && Buffer.isBuffer(req.body) ? req.body : undefined;

      const webReq = new Request(fullUrl, {
        method: req.method,
        headers,
        body: bodyBuffer ? new Uint8Array(bodyBuffer) : undefined,
      });

      const webRes = await handleApiRequest(webReq, env, db, { isLocalPreview });
      res.status(webRes.status);
      const setCookies = typeof webRes.headers.getSetCookie === 'function' ? webRes.headers.getSetCookie() : [];
      webRes.headers.forEach((value, key) => {
        if (key.toLowerCase() !== 'set-cookie') {
          res.setHeader(key, value);
        }
      });
      for (const cookie of setCookies) {
        res.append('Set-Cookie', cookie);
      }
      const text = await webRes.text();
      res.send(text);
    } catch (err) {
      console.error('API handler error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  app.listen(3000, '0.0.0.0', () => {
    console.log('Thai Exchange Guide preview server listening on http://0.0.0.0:3000');
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
