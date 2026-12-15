import { and, eq, sql } from "drizzle-orm";

import type { BackfillBody, BackfillResult } from "~/lib/cli-api";
import { SOURCE_LABELS } from "~/lib/cli-constants";
import { addDays, localDateOf } from "~/lib/dates";
import type { Db } from "~/server/db";
import { dailyActivity, sources, users } from "~/server/db/schema";
import { snakeCase } from "~/server/ingest/store";
import {
  COUNT_FIELDS,
  DAILY_LIMITS,
  INGEST_MAX_AGE_DAYS,
} from "~/server/scoring/config";
import { recomputeUser } from "~/server/scoring/recompute";

/**
 * Stores days counted from local history. Reconciling with live OTel data:
 * a backfilled row replaces its own earlier numbers, so re-runs are
 * idempotent; a row that OTel has counted into (`from_otel`) is never touched,
 * so no day is counted from both. See PLAN.md, "Backfill".
 */
export async function storeBackfill(
  db: Db,
  userId: string,
  body: BackfillBody,
  now = new Date(),
): Promise<BackfillResult | { error: string }> {
  const [user] = await db
    .select({ timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) return { error: "Unknown user." };

  const today = localDateOf(now, user.timezone);
  const earliest = addDays(today, -(INGEST_MAX_AGE_DAYS - 1));
  if (body.days.some((d) => d.date > today || d.date < earliest)) {
    return { error: `Dates must be between ${earliest} and ${today}.` };
  }
  if (body.days.length === 0) return { stored: 0, skipped: [] };

  const stored = await db.transaction(async (tx) => {
    await tx
      .insert(sources)
      .values({ userId, kind: body.source, label: SOURCE_LABELS[body.source] })
      .onConflictDoNothing();
    const [source] = await tx
      .select({ id: sources.id })
      .from(sources)
      .where(and(eq(sources.userId, userId), eq(sources.kind, body.source)));

    // The body names fields as the columns do (tokens_in for tokensIn).
    const rows = body.days.map((d) => ({
      userId,
      sourceId: source!.id,
      localDate: d.date,
      ...Object.fromEntries(
        COUNT_FIELDS.map((f) => [
          f,
          Math.min(
            d[snakeCase(f) as keyof typeof d] as number,
            DAILY_LIMITS[f],
          ),
        ]),
      ),
      models: d.models,
      fromOtel: false,
      updatedAt: now,
    }));

    return tx
      .insert(dailyActivity)
      .values(rows)
      .onConflictDoUpdate({
        target: [
          dailyActivity.userId,
          dailyActivity.sourceId,
          dailyActivity.localDate,
        ],
        set: {
          ...Object.fromEntries(
            [...COUNT_FIELDS, "models"].map((f) => [
              f,
              sql.raw(`excluded.${snakeCase(f)}`),
            ]),
          ),
          updatedAt: now,
        },
        setWhere: eq(dailyActivity.fromOtel, false),
      })
      .returning({ date: dailyActivity.localDate });
  });

  if (stored.length > 0) await recomputeUser(db, userId, now);
  const written = new Set(stored.map((r) => r.date));
  return {
    stored: written.size,
    skipped: body.days.map((d) => d.date).filter((d) => !written.has(d)),
  };
}
