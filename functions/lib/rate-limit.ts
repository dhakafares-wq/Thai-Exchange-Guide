import { DbClient } from './types.ts';

export async function checkRateLimit(
  db: DbClient,
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const nextResetIso = new Date(now + windowSeconds * 1000).toISOString();

  const existing = await db.execute({
    sql: `SELECT count, window_reset_at FROM rate_limits WHERE key = ?`,
    args: [key],
  });

  if (existing.rows.length === 0) {
    await db.execute({
      sql: `INSERT OR REPLACE INTO rate_limits (key, count, window_reset_at) VALUES (?, 1, ?)`,
      args: [key, nextResetIso],
    });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const row = existing.rows[0];
  const resetMs = Date.parse(String(row.window_reset_at));

  if (!Number.isFinite(resetMs) || resetMs <= now) {
    await db.execute({
      sql: `UPDATE rate_limits SET count = 1, window_reset_at = ? WHERE key = ?`,
      args: [nextResetIso, key],
    });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const currentCount = Number(row.count);
  if (currentCount >= maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((resetMs - now) / 1000)),
    };
  }

  await db.execute({
    sql: `UPDATE rate_limits SET count = count + 1 WHERE key = ? AND window_reset_at > ?`,
    args: [key, nowIso],
  });

  return { allowed: true, retryAfterSeconds: 0 };
}

export function getClientIdentifier(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown-client'
  );
}
