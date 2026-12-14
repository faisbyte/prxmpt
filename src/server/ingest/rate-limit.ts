import { sql } from "drizzle-orm";

import type { Db } from "~/server/db";
import { ingestRateLimits } from "~/server/db/schema";

/**
 * Requests one API token may make per minute across both OTLP routes. Claude
 * Code at default export intervals sends about 13 a minute per process, so
 * this leaves room for many parallel sessions on one token.
 */
export const INGEST_REQUESTS_PER_MINUTE = 300;

const WINDOW_MS = 60_000;

/**
 * Counts one request against the token's current minute. Stored in Postgres
 * so the limit holds across serverless instances.
 */
export async function takeRateLimit(
  db: Db,
  tokenId: string,
  now = new Date(),
  limit = INGEST_REQUESTS_PER_MINUTE,
): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> {
  const windowStart = new Date(
    Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS,
  );
  const [row] = await db
    .insert(ingestRateLimits)
    .values({ tokenId, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: ingestRateLimits.tokenId,
      set: {
        count: sql`case when ${ingestRateLimits.windowStart} = excluded.window_start
          then ${ingestRateLimits.count} + 1 else 1 end`,
        windowStart: sql`excluded.window_start`,
      },
    })
    .returning({ count: ingestRateLimits.count });

  if (row!.count <= limit) return { allowed: true };
  const retryAfterSeconds = Math.ceil(
    (windowStart.getTime() + WINDOW_MS - now.getTime()) / 1000,
  );
  return { allowed: false, retryAfterSeconds };
}
