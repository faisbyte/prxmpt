import { inArray } from "drizzle-orm";

import { localDateOf } from "~/lib/dates";
import type { Db } from "~/server/db";
import { dailyActivity, sources, users } from "~/server/db/schema";
import { recomputeUser } from "~/server/scoring/recompute";

import { DEMO_PERSONAS, demoActivity } from "./personas";

/**
 * Replaces the demo profiles (and only those) with a fresh year of activity
 * ending today in each persona's time zone, then scores them.
 */
export async function seedDemo(db: Db, now = new Date()) {
  await db.delete(users).where(
    inArray(
      users.handle,
      DEMO_PERSONAS.map((p) => p.handle),
    ),
  );

  for (const persona of DEMO_PERSONAS) {
    const [user] = await db
      .insert(users)
      .values({
        name: persona.name,
        handle: persona.handle,
        timezone: persona.timezone,
        isPublic: true,
      })
      .returning({ id: users.id });
    const [source] = await db
      .insert(sources)
      .values({
        userId: user!.id,
        kind: "claude_code",
        label: "Claude Code",
        lastSyncedAt: now,
      })
      .returning({ id: sources.id });

    const days = demoActivity(persona, localDateOf(now, persona.timezone));
    if (days.length > 0) {
      await db
        .insert(dailyActivity)
        .values(
          days.map((d) => ({ ...d, userId: user!.id, sourceId: source!.id })),
        );
    }
    await recomputeUser(db, user!.id, now);
  }
}
