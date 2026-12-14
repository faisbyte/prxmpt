import { db } from "~/server/db";
import { dailyActivity, sources, users } from "~/server/db/schema";
import { emptySignals, type DailySignals } from "~/server/scoring/score";

let n = 0;

export async function createUser(
  overrides: Partial<typeof users.$inferInsert> = {},
) {
  n++;
  const [user] = await db
    .insert(users)
    .values({
      handle: `user${n}`,
      timezone: "UTC",
      name: `User ${n}`,
      ...overrides,
    })
    .returning();
  return user!;
}

export async function createSource(
  userId: string,
  kind: (typeof sources.$inferInsert)["kind"] = "claude_code",
) {
  const [source] = await db
    .insert(sources)
    .values({ userId, kind, label: kind })
    .returning();
  return source!;
}

export async function addActivity(
  userId: string,
  sourceId: string,
  localDate: string,
  signals: Partial<DailySignals> & { models?: Record<string, number> },
) {
  await db.insert(dailyActivity).values({
    userId,
    sourceId,
    localDate,
    ...emptySignals(),
    ...signals,
  });
}
