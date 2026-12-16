import { and, eq, inArray, lt, sql } from "drizzle-orm";

import { SOURCE_LABELS } from "~/lib/cli-constants";
import { localDateOf, type IsoDate } from "~/lib/dates";
import type { Db } from "~/server/db";
import {
  dailyActivity,
  ingestKeys,
  ingestSessions,
  sources,
  users,
} from "~/server/db/schema";
import {
  COUNT_FIELDS,
  DAILY_LIMITS,
  SESSION_MEMORY_DAYS,
  type CountField,
} from "~/server/scoring/config";
import { recomputeUser } from "~/server/scoring/recompute";

import type { ActivityEvent, SourceKind } from "./parse";
import { addSessionTime } from "./session-time";

export const snakeCase = (s: string) =>
  s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Postgres allows 65,535 bind parameters per statement. */
const KEY_CHUNK = 5000;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const chunks = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / KEY_CHUNK) }, (_, i) =>
    items.slice(i * KEY_CHUNK, (i + 1) * KEY_CHUNK),
  );

/**
 * Gives one source's new events their sessions and active time, and remembers
 * where each session got to. Safe under concurrent batches because storeEvents
 * has already locked the source's row for this transaction.
 */
async function timeSessions(
  tx: Tx,
  sourceId: string,
  events: ActivityEvent[],
  now: Date,
): Promise<ActivityEvent[]> {
  const keys = [...new Set(events.flatMap((e) => e.session ?? []))];
  if (keys.length === 0) return events;

  const known = new Map<string, Date>();
  for (const chunk of chunks(keys)) {
    const rows = await tx
      .select({ key: ingestSessions.key, at: ingestSessions.lastEventAt })
      .from(ingestSessions)
      .where(
        and(
          eq(ingestSessions.sourceId, sourceId),
          inArray(ingestSessions.key, chunk),
        ),
      );
    for (const { key, at } of rows) known.set(key, at);
  }

  const { events: timed, last } = addSessionTime(events, known);
  for (const chunk of chunks([...last])) {
    await tx
      .insert(ingestSessions)
      .values(
        chunk.map(([key, lastEventAt]) => ({ sourceId, key, lastEventAt })),
      )
      .onConflictDoUpdate({
        target: [ingestSessions.sourceId, ingestSessions.key],
        set: { lastEventAt: sql`excluded.last_event_at` },
      });
  }
  await tx
    .delete(ingestSessions)
    .where(
      and(
        eq(ingestSessions.sourceId, sourceId),
        lt(
          ingestSessions.lastEventAt,
          new Date(now.getTime() - SESSION_MEMORY_DAYS * 86_400_000),
        ),
      ),
    );
  return timed;
}

type DayTotals = {
  sourceId: string;
  localDate: IsoDate;
  counts: Record<CountField, number>;
  models: Record<string, number>;
};

/**
 * Adds events to a user's daily_activity, skipping any whose key was already
 * stored, then recomputes the user's scores. Safe to call with replays.
 */
export async function storeEvents(
  db: Db,
  userId: string,
  events: ActivityEvent[],
  now = new Date(),
): Promise<{ counted: number }> {
  const unique = [...new Map(events.map((e) => [e.key, e])).values()];
  if (unique.length === 0) return { counted: 0 };

  const counted = await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ timezone: users.timezone })
      .from(users)
      .where(eq(users.id, userId));
    if (!user) return 0;

    const sourceIds = new Map<SourceKind, string>();
    for (const kind of new Set(unique.map((e) => e.source))) {
      const [source] = await tx
        .insert(sources)
        .values({ userId, kind, label: SOURCE_LABELS[kind], lastSyncedAt: now })
        .onConflictDoUpdate({
          target: [sources.userId, sources.kind],
          set: { lastSyncedAt: now },
        })
        .returning({ id: sources.id });
      sourceIds.set(kind, source!.id);
    }

    const fresh = new Set<string>();
    for (const chunk of chunks(unique)) {
      const inserted = await tx
        .insert(ingestKeys)
        .values(
          chunk.map((e) => ({
            userId,
            sourceId: sourceIds.get(e.source)!,
            key: e.key,
          })),
        )
        .onConflictDoNothing()
        .returning({ key: ingestKeys.key });
      for (const { key } of inserted) fresh.add(key);
    }

    const counting: ActivityEvent[] = [];
    for (const [kind, sourceId] of sourceIds) {
      const added = unique.filter((e) => e.source === kind && fresh.has(e.key));
      counting.push(...(await timeSessions(tx, sourceId, added, now)));
    }

    const days = new Map<string, DayTotals>();
    for (const event of counting) {
      const sourceId = sourceIds.get(event.source)!;
      const localDate = localDateOf(event.at, user.timezone);
      const id = `${sourceId}|${localDate}`;
      const day = days.get(id) ?? {
        sourceId,
        localDate,
        counts: Object.fromEntries(
          COUNT_FIELDS.map((f) => [f, 0]),
        ) as DayTotals["counts"],
        models: {},
      };
      for (const field of COUNT_FIELDS)
        day.counts[field] += event.counts[field] ?? 0;
      if (event.model)
        day.models[event.model] = (day.models[event.model] ?? 0) + 1;
      days.set(id, day);
    }

    for (const day of days.values()) {
      for (const f of COUNT_FIELDS) {
        day.counts[f] = Math.min(day.counts[f], DAILY_LIMITS[f]);
      }
      await tx
        .insert(dailyActivity)
        .values({
          userId,
          sourceId: day.sourceId,
          localDate: day.localDate,
          ...day.counts,
          models: day.models,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            dailyActivity.userId,
            dailyActivity.sourceId,
            dailyActivity.localDate,
          ],
          set: {
            ...Object.fromEntries(
              // Add, clamp to the daily limit, and never go below the old value.
              COUNT_FIELDS.map((f) => [
                f,
                sql`greatest(${dailyActivity[f]}, least(${dailyActivity[f]} + excluded.${sql.identifier(snakeCase(f))}, ${DAILY_LIMITS[f]}))`,
              ]),
            ),
            models: sql`(
              SELECT coalesce(jsonb_object_agg(k, total), '{}'::jsonb)
              FROM (
                SELECT k, sum(v::numeric) AS total
                FROM (
                  SELECT key AS k, value AS v FROM jsonb_each_text(${dailyActivity.models})
                  UNION ALL
                  SELECT key, value FROM jsonb_each_text(excluded.models)
                ) merged
                GROUP BY k
              ) totals
            )`,
            fromOtel: true,
            updatedAt: now,
          },
        });
    }
    return fresh.size;
  });

  if (counted > 0) await recomputeUser(db, userId, now);
  return { counted };
}
