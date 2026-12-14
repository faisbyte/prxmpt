import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";

import { resetDb } from "../../../../tests/helpers/db";
import {
  addActivity,
  createSource,
  createUser,
} from "../../../../tests/helpers/fixtures";
import { callerFor } from "../../../../tests/helpers/trpc";
import { db } from "~/server/db";
import { userStats } from "~/server/db/schema";

beforeEach(resetDb);

describe("user.me", () => {
  test("a new user has no handle yet", async () => {
    const user = await createUser({ handle: null });
    const me = await callerFor(user.id).user.me();
    expect(me).toMatchObject({ handle: null, timezone: "UTC", isPublic: true });
  });

  test("requires a session", async () => {
    await expect(callerFor(null).user.me()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

describe("user.setProfile", () => {
  test("saves a normalized handle and the time zone", async () => {
    const user = await createUser({ handle: null });
    await callerFor(user.id).user.setProfile({
      handle: " Ada ",
      timezone: "Europe/London",
    });
    expect(await callerFor(user.id).user.me()).toMatchObject({
      handle: "ada",
      timezone: "Europe/London",
    });
  });

  test("rejects a handle someone else has", async () => {
    await createUser({ handle: "ada" });
    const user = await createUser({ handle: null });
    await expect(
      callerFor(user.id).user.setProfile({ handle: "ada", timezone: "UTC" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  test("lets a user keep their own handle", async () => {
    const user = await createUser({ handle: "ada" });
    await callerFor(user.id).user.setProfile({
      handle: "ada",
      timezone: "Asia/Tokyo",
    });
    expect((await callerFor(user.id).user.me()).timezone).toBe("Asia/Tokyo");
  });

  test("rejects an unknown time zone", async () => {
    const user = await createUser({ handle: null });
    await expect(
      callerFor(user.id).user.setProfile({
        handle: "ada",
        timezone: "Mars/Base",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  test("recomputes stats so 'today' follows the new time zone", async () => {
    const user = await createUser({ handle: "ada" });
    const source = await createSource(user.id);
    await addActivity(user.id, source.id, "2000-01-01", {
      prompts_substantive: 9,
    });

    await callerFor(user.id).user.setProfile({
      handle: "ada",
      timezone: "Asia/Tokyo",
    });

    const [stats] = await db
      .select()
      .from(userStats)
      .where(eq(userStats.userId, user.id));
    expect(stats?.longestStreak).toBe(1);
  });
});
