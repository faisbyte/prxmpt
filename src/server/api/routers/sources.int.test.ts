import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";

import { resetDb } from "../../../../tests/helpers/db";
import {
  addActivity,
  createSource,
  createUser,
} from "../../../../tests/helpers/fixtures";
import { callerFor } from "../../../../tests/helpers/trpc";
import { db } from "~/server/db";
import { dailyActivity, dailyScores, ingestKeys } from "~/server/db/schema";
import { recomputeUser } from "~/server/scoring/recompute";

beforeEach(resetDb);

test("lists the user's own sources", async () => {
  const user = await createUser();
  await createSource(user.id, "claude_code");
  await createSource((await createUser()).id, "codex");

  const list = await callerFor(user.id).sources.list();

  expect(list.map((s) => s.kind)).toEqual(["claude_code"]);
  expect(Object.keys(list[0]!).sort()).toEqual(
    ["id", "kind", "label", "lastSyncedAt"].sort(),
  );
});

test("deleting a source removes its history and rescores the user", async () => {
  const user = await createUser();
  const keep = await createSource(user.id, "claude_code");
  const drop = await createSource(user.id, "codex");
  const today = new Date().toISOString().slice(0, 10);
  await addActivity(user.id, keep.id, today, { prompts_substantive: 5 });
  await addActivity(user.id, drop.id, today, { prompts_substantive: 50 });
  await db
    .insert(ingestKeys)
    .values({ userId: user.id, sourceId: drop.id, key: "k" });
  await recomputeUser(db, user.id);

  await callerFor(user.id).sources.delete({ id: drop.id });

  const activity = await db
    .select()
    .from(dailyActivity)
    .where(eq(dailyActivity.userId, user.id));
  expect(activity.map((a) => a.sourceId)).toEqual([keep.id]);
  expect(await db.select().from(ingestKeys)).toEqual([]);
  const [score] = await db
    .select()
    .from(dailyScores)
    .where(eq(dailyScores.userId, user.id));
  expect(score?.points).toBe(5);
});

test("users cannot delete someone else's source", async () => {
  const owner = await createUser();
  const source = await createSource(owner.id);
  const other = await createUser();

  await expect(
    callerFor(other.id).sources.delete({ id: source.id }),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await callerFor(owner.id).sources.list()).toHaveLength(1);
});

test("user.setVisibility hides and shows the profile", async () => {
  const user = await createUser({ handle: "ada" });
  await callerFor(user.id).user.setVisibility({ isPublic: false });
  await expect(
    callerFor(null).profile.byHandle({ handle: "ada" }),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await callerFor(user.id).user.setVisibility({ isPublic: true });
  await expect(
    callerFor(null).profile.byHandle({ handle: "ada" }),
  ).resolves.toBeTruthy();
});
