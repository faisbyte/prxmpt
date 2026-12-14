import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { resetDb } from "../../../../tests/helpers/db";
import {
  addActivity,
  createSource,
  createUser,
} from "../../../../tests/helpers/fixtures";
import { callerFor } from "../../../../tests/helpers/trpc";
import { db } from "~/server/db";
import { recomputeUser } from "~/server/scoring/recompute";

beforeEach(async () => {
  await resetDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-10T12:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

async function seeded(overrides: Parameters<typeof createUser>[0] = {}) {
  const user = await createUser({ handle: "ada", name: "Ada L", ...overrides });
  const claude = await createSource(user.id, "claude_code");
  const codex = await createSource(user.id, "codex");
  await addActivity(user.id, claude.id, "2026-03-10", {
    prompts_substantive: 4,
    agent_sessions: 1,
    agent_active_min: 42.5,
    tool_calls: 30,
  });
  await addActivity(user.id, codex.id, "2026-03-10", { prompts_short: 2 });
  await addActivity(user.id, claude.id, "2026-03-09", {
    prompts_substantive: 6,
  });
  await addActivity(user.id, claude.id, "2025-01-01", {
    prompts_substantive: 9,
  }); // outside window
  await recomputeUser(db, user.id);
  return user;
}

describe("profile.byHandle", () => {
  test("returns the user's days in the last 365 with a per-source breakdown", async () => {
    await seeded();
    const profile = await callerFor(null).profile.byHandle({ handle: "ADA" });

    expect(profile.user).toMatchObject({ handle: "ada", name: "Ada L" });
    expect(profile.today).toBe("2026-03-10");
    expect(profile.days.map((d) => d.date)).toEqual([
      "2026-03-09",
      "2026-03-10",
    ]);

    const today = profile.days[1]!;
    expect(today.level).toBeGreaterThan(0);
    expect(today.sources).toEqual([
      {
        kind: "claude_code",
        label: "claude_code",
        prompts: 4,
        sessions: 1,
        activeMinutes: 43,
        toolCalls: 30,
      },
      {
        kind: "codex",
        label: "codex",
        prompts: 2,
        sessions: 0,
        activeMinutes: 0,
        toolCalls: 0,
      },
    ]);
  });

  test("reports streaks and active days", async () => {
    await seeded();
    const { stats } = await callerFor(null).profile.byHandle({ handle: "ada" });
    expect(stats).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      activeDays365: 2,
    });
  });

  test("a streak whose last day has passed reads as zero", async () => {
    await seeded();
    vi.setSystemTime(new Date("2026-03-13T12:00:00.000Z"));
    const { stats } = await callerFor(null).profile.byHandle({ handle: "ada" });
    expect(stats.currentStreak).toBe(0);
    expect(stats.longestStreak).toBe(2);
  });

  test("today follows the profile's time zone", async () => {
    await seeded({ timezone: "Pacific/Kiritimati" }); // UTC+14: already 11 March
    const { today } = await callerFor(null).profile.byHandle({ handle: "ada" });
    expect(today).toBe("2026-03-11");
  });

  test("an unknown handle is NOT_FOUND", async () => {
    await expect(
      callerFor(null).profile.byHandle({ handle: "nobody" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("a private profile is NOT_FOUND to others but visible to its owner", async () => {
    const user = await seeded({ isPublic: false });
    const stranger = await createUser();
    await expect(
      callerFor(stranger.id).profile.byHandle({ handle: "ada" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const own = await callerFor(user.id).profile.byHandle({ handle: "ada" });
    expect(own.days).toHaveLength(2);
  });

  test("totals model requests across sources in the window, most used first", async () => {
    const user = await createUser({ handle: "ada" });
    const claude = await createSource(user.id, "claude_code");
    const codex = await createSource(user.id, "codex");
    await addActivity(user.id, claude.id, "2026-03-10", {
      prompts_substantive: 4,
      models: { "claude-opus-5-5": 12, "claude-haiku-5-5": 3 },
    });
    await addActivity(user.id, codex.id, "2026-03-10", {
      prompts_substantive: 1,
      models: { "claude-haiku-5-5": 20 },
    });
    await addActivity(user.id, claude.id, "2026-03-01", {
      prompts_substantive: 4,
      models: { "claude-opus-5-5": 5 },
    });
    await addActivity(user.id, claude.id, "2025-01-01", {
      prompts_substantive: 9,
      models: { "old-model": 99 },
    }); // outside window
    await recomputeUser(db, user.id);

    const { models } = await callerFor(null).profile.byHandle({
      handle: "ada",
    });
    expect(models).toEqual([
      { name: "claude-haiku-5-5", requests: 23 },
      { name: "claude-opus-5-5", requests: 17 },
    ]);
  });

  test("a user with no activity gets an empty profile", async () => {
    await createUser({ handle: "new" });
    const profile = await callerFor(null).profile.byHandle({ handle: "new" });
    expect(profile.days).toEqual([]);
    expect(profile.models).toEqual([]);
    expect(profile.stats).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      activeDays365: 0,
    });
  });
});
