import { eq } from "drizzle-orm";

import { localDateOf } from "~/lib/dates";
import type { Db } from "~/server/db";
import {
  dailyActivity,
  dailyScores,
  users,
  userStats,
} from "~/server/db/schema";

import { scoreUser } from "./score-user";

/** Rebuilds a user's daily_scores and user_stats from daily_activity. */
export async function recomputeUser(db: Db, userId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ timezone: users.timezone })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!user) return;

    const rows = await tx
      .select()
      .from(dailyActivity)
      .where(eq(dailyActivity.userId, userId));

    const { days, stats } = scoreUser(
      rows.map((r) => ({ localDate: r.localDate, signals: r })),
      localDateOf(now, user.timezone),
    );

    await tx.delete(dailyScores).where(eq(dailyScores.userId, userId));
    if (days.length > 0) {
      await tx.insert(dailyScores).values(days.map((d) => ({ userId, ...d })));
    }

    const values = { ...stats, updatedAt: now };
    await tx
      .insert(userStats)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: userStats.userId, set: values });
  });
}
