import { and, asc, eq, gte, lte } from "drizzle-orm";

import { addDays, localDateOf } from "~/lib/dates";
import type { Db } from "~/server/db";
import {
  dailyActivity,
  dailyScores,
  sources,
  users,
  userStats,
} from "~/server/db/schema";
import { LEVEL_WINDOW_DAYS } from "~/server/scoring/config";
import { currentStreakAsOf } from "~/server/scoring/streaks";

export type SourceDay = {
  kind: string;
  label: string;
  prompts: number;
  sessions: number;
  activeMinutes: number;
  toolCalls: number;
};

export type Profile = NonNullable<Awaited<ReturnType<typeof getProfile>>>;

/**
 * A user's last 365 days, per-source breakdown and streaks, or null when the
 * handle is unknown or the profile is private and `viewerId` isn't its owner.
 */
export async function getProfile(
  db: Db,
  handle: string,
  viewerId: string | null,
) {
  const [user] = await db
    .select({
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
      timezone: users.timezone,
      isPublic: users.isPublic,
    })
    .from(users)
    .where(eq(users.handle, handle.trim().toLowerCase()));
  if (!user?.handle || (!user.isPublic && viewerId !== user.id)) {
    return null;
  }

  const today = localDateOf(new Date(), user.timezone);
  const start = addDays(today, -(LEVEL_WINDOW_DAYS - 1));
  const inWindow = <
    T extends typeof dailyScores.localDate | typeof dailyActivity.localDate,
  >(
    column: T,
  ) => and(gte(column, start), lte(column, today));

  const [scores, activity, [stats]] = await Promise.all([
    db
      .select()
      .from(dailyScores)
      .where(
        and(eq(dailyScores.userId, user.id), inWindow(dailyScores.localDate)),
      )
      .orderBy(asc(dailyScores.localDate)),
    db
      .select({
        row: dailyActivity,
        kind: sources.kind,
        label: sources.label,
      })
      .from(dailyActivity)
      .innerJoin(sources, eq(sources.id, dailyActivity.sourceId))
      .where(
        and(
          eq(dailyActivity.userId, user.id),
          inWindow(dailyActivity.localDate),
        ),
      )
      .orderBy(asc(sources.kind)),
    db.select().from(userStats).where(eq(userStats.userId, user.id)),
  ]);

  const byDate = new Map<string, SourceDay[]>();
  const modelTotals = new Map<string, number>();
  for (const { row, kind, label } of activity) {
    for (const [name, requests] of Object.entries(row.models)) {
      modelTotals.set(name, (modelTotals.get(name) ?? 0) + requests);
    }
    const list = byDate.get(row.localDate) ?? [];
    list.push({
      kind,
      label,
      prompts: row.prompts_substantive + row.prompts_short,
      sessions: row.agent_sessions,
      activeMinutes: Math.round(row.agent_active_min),
      toolCalls: row.tool_calls,
    });
    byDate.set(row.localDate, list);
  }

  const days = scores.map((s) => ({
    date: s.localDate,
    level: s.level,
    points: s.points,
    sources: byDate.get(s.localDate) ?? [],
  }));

  return {
    user: { handle: user.handle, name: user.name, image: user.image },
    today,
    days,
    /** Model requests over the window, most used first. */
    models: [...modelTotals]
      .map(([name, requests]) => ({ name, requests }))
      .sort((a, b) => b.requests - a.requests || a.name.localeCompare(b.name)),
    stats: {
      currentStreak: stats
        ? currentStreakAsOf(
            {
              currentStreak: stats.currentStreak,
              lastActiveDate: stats.lastActiveDate,
            },
            today,
          )
        : 0,
      longestStreak: stats?.longestStreak ?? 0,
      // Counted here, not read from user_stats, because the window moves daily.
      activeDays365: days.filter((d) => d.level > 0).length,
    },
  };
}
