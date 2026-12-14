import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import { localDateOf } from "~/lib/dates";
import { db } from "~/server/db";
import { dailyActivity, sources, users } from "~/server/db/schema";
import { getProfile } from "~/server/profile";

import { DEMO_PERSONAS, demoActivity } from "./personas";
import { seedDemo } from "./seed";

const NOW = new Date("2026-12-14T12:00:00.000Z");

beforeEach(async () => {
  await resetDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const rowCount = async () =>
  (await db.select({ n: count() }).from(dailyActivity))[0]!.n;

describe("seedDemo", () => {
  test("creates each persona as a public profile with a year of activity", async () => {
    await seedDemo(db, NOW);

    for (const persona of DEMO_PERSONAS) {
      const profile = await getProfile(db, persona.handle, null);
      expect(profile?.user).toMatchObject({
        handle: persona.handle,
        name: persona.name,
      });
      const today = localDateOf(NOW, persona.timezone);
      expect(profile!.today).toBe(today);
      expect(profile!.days).toHaveLength(demoActivity(persona, today).length);
      expect(profile!.models.length).toBeGreaterThan(0);
    }

    const [agentSource] = await db
      .select({ kind: sources.kind })
      .from(sources)
      .innerJoin(users, eq(users.id, sources.userId))
      .where(eq(users.handle, "demo-agents"));
    expect(agentSource).toEqual({ kind: "claude_code" });
  });

  test("scores the personas, so streaks show", async () => {
    await seedDemo(db, NOW);
    const fresh = await getProfile(db, "demo-new", null);
    expect(fresh!.stats).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      activeDays365: 2,
    });
    const bursts = await getProfile(db, "demo-bursts", null);
    expect(bursts!.stats.currentStreak).toBeGreaterThanOrEqual(6);
  });

  test("running it again replaces the demo data instead of adding to it", async () => {
    await seedDemo(db, NOW);
    const first = await rowCount();
    await seedDemo(db, NOW);
    expect(await rowCount()).toBe(first);
  });

  test("leaves other users alone", async () => {
    const someone = await createUser({ handle: "ada" });
    await seedDemo(db, NOW);
    const [still] = await db
      .select({ handle: users.handle })
      .from(users)
      .where(eq(users.id, someone.id));
    expect(still).toEqual({ handle: "ada" });
  });
});
