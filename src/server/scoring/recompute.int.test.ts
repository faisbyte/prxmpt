import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";

import {
  addActivity,
  createSource,
  createUser,
} from "../../../tests/helpers/fixtures";
import { resetDb } from "../../../tests/helpers/db";
import { db } from "~/server/db";
import { dailyScores, sources, userStats } from "~/server/db/schema";

import { recomputeUser } from "./recompute";

beforeEach(resetDb);

const NOW = new Date("2026-03-10T12:00:00Z");

test("writes a score row per day and the user's stats", async () => {
  const user = await createUser();
  const source = await createSource(user.id);
  await addActivity(user.id, source.id, "2026-03-09", {
    prompts_substantive: 10,
  });
  await addActivity(user.id, source.id, "2026-03-10", { agent_sessions: 2 });

  await recomputeUser(db, user.id, NOW);

  const scores = await db
    .select()
    .from(dailyScores)
    .where(eq(dailyScores.userId, user.id))
    .orderBy(dailyScores.localDate);
  expect(scores.map((s) => [s.localDate, s.points, s.level])).toEqual([
    ["2026-03-09", 10, 4],
    ["2026-03-10", 6, 2],
  ]);

  const [stats] = await db
    .select()
    .from(userStats)
    .where(eq(userStats.userId, user.id));
  expect(stats).toMatchObject({
    currentStreak: 2,
    longestStreak: 2,
    activeDays365: 2,
    lastActiveDate: "2026-03-10",
  });
});

test("today is the user's local date, not UTC", async () => {
  // 12:00 UTC on 10 March is already 11 March in Auckland.
  const user = await createUser({ timezone: "Pacific/Auckland" });
  const source = await createSource(user.id);
  await addActivity(user.id, source.id, "2026-03-09", {
    prompts_substantive: 10,
  });

  await recomputeUser(db, user.id, NOW);

  const [stats] = await db
    .select()
    .from(userStats)
    .where(eq(userStats.userId, user.id));
  expect(stats?.currentStreak).toBe(0);
});

test("deleting a source removes its activity from the scores", async () => {
  const user = await createUser();
  const claude = await createSource(user.id, "claude_code");
  const codex = await createSource(user.id, "codex");
  await addActivity(user.id, claude.id, "2026-03-10", {
    prompts_substantive: 5,
  });
  await addActivity(user.id, codex.id, "2026-03-10", {
    prompts_substantive: 7,
  });
  await recomputeUser(db, user.id, NOW);

  await db.delete(sources).where(eq(sources.id, codex.id));
  await recomputeUser(db, user.id, NOW);

  const scores = await db
    .select()
    .from(dailyScores)
    .where(eq(dailyScores.userId, user.id));
  expect(scores.map((s) => s.points)).toEqual([5]);
});

test("a day whose activity is all gone loses its score row", async () => {
  const user = await createUser();
  const source = await createSource(user.id);
  await addActivity(user.id, source.id, "2026-03-10", {
    prompts_substantive: 5,
  });
  await recomputeUser(db, user.id, NOW);

  await db.delete(sources).where(eq(sources.id, source.id));
  await recomputeUser(db, user.id, NOW);

  expect(await db.select().from(dailyScores)).toEqual([]);
});
