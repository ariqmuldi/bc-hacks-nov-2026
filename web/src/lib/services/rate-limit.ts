import "server-only";
import { sql } from "drizzle-orm";
import { rows } from "@/lib/db/client";
import type { DbOrTx } from "@/lib/db/client";
import { at } from "@/lib/db/sql";

export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number };

/**
 * Fixed-window counter kept in the database, so it also works when requests land on
 * different server instances. `key` should name the action and who is doing it,
 * for example `pin:<business>:<ip>`.
 */
export async function consumeRateLimit(
  db: DbOrTx,
  key: string,
  limit: number,
  windowSeconds: number,
  now: Date = new Date(),
): Promise<RateLimitResult> {
  const resetAt = new Date(now.getTime() + windowSeconds * 1000);
  const [row] = await rows<{ count: number; reset_ms: number }>(
    db,
    sql`
      insert into rate_limits (key, count, reset_at)
      values (${key}, 1, ${at(resetAt)})
      on conflict (key) do update set
        count = case when rate_limits.reset_at <= ${at(now)} then 1 else rate_limits.count + 1 end,
        reset_at = case when rate_limits.reset_at <= ${at(now)} then ${at(resetAt)} else rate_limits.reset_at end
      returning count, (extract(epoch from reset_at) * 1000)::float8 as reset_ms
    `,
  );
  const count = row?.count ?? 1;
  const resetMs = row?.reset_ms ?? resetAt.getTime();
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(0, Math.ceil((resetMs - now.getTime()) / 1000)),
  };
}
