import "server-only";

import { getDatabase } from "@/lib/server-state";

type Database = ReturnType<typeof getDatabase>;

export async function enforceRateLimit(
  db: Database,
  scope: string,
  identity: string,
  limit: number,
  windowMs: number,
) {
  const now = Date.now();
  const windowStartedAt = Math.floor(now / windowMs) * windowMs;
  const key = `${scope}:${identity}:${windowStartedAt}`.slice(0, 240);
  await db.prepare(
    `INSERT INTO request_rate_limits (key, window_started_at, count)
     VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET count = count + 1`,
  ).bind(key, windowStartedAt).run();
  const row = await db.prepare(
    "SELECT count FROM request_rate_limits WHERE key = ?",
  ).bind(key).first<{ count: number }>();
  if ((row?.count ?? 1) > limit) {
    throw new Error("RATE_LIMIT");
  }
}
