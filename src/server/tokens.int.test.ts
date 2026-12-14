import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";

import { resetDb } from "../../tests/helpers/db";
import { createUser } from "../../tests/helpers/fixtures";
import { callerFor } from "../../tests/helpers/trpc";
import { db } from "~/server/db";
import { apiTokens } from "~/server/db/schema";

import { authenticateToken } from "./tokens";

beforeEach(resetDb);

test("creating a token returns it once and stores only its hash", async () => {
  const user = await createUser();
  const { token } = await callerFor(user.id).tokens.create({ name: "laptop" });

  const rows = await db.select().from(apiTokens);
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain(token);
});

test("listing never exposes hashes", async () => {
  const user = await createUser();
  await callerFor(user.id).tokens.create({ name: "laptop" });
  const [listed] = await callerFor(user.id).tokens.list();
  expect(Object.keys(listed!).sort()).toEqual(
    ["createdAt", "id", "lastUsedAt", "name", "revokedAt"].sort(),
  );
});

test("a valid token authenticates its user and records last use", async () => {
  const user = await createUser();
  const { token } = await callerFor(user.id).tokens.create({ name: "laptop" });

  const result = await authenticateToken(db, `Bearer ${token}`);

  expect(result?.userId).toBe(user.id);
  const [row] = await db.select().from(apiTokens);
  expect(row?.lastUsedAt).toBeInstanceOf(Date);
});

test("revoked and unknown tokens do not authenticate", async () => {
  const user = await createUser();
  const { token, id } = await callerFor(user.id).tokens.create({
    name: "laptop",
  });
  await callerFor(user.id).tokens.revoke({ id });

  expect(await authenticateToken(db, `Bearer ${token}`)).toBeNull();
  expect(await authenticateToken(db, "Bearer prxmpt_nope")).toBeNull();
  expect(await authenticateToken(db, null)).toBeNull();
});

test("users cannot revoke someone else's token", async () => {
  const owner = await createUser();
  const other = await createUser();
  const { id } = await callerFor(owner.id).tokens.create({ name: "laptop" });

  await expect(callerFor(other.id).tokens.revoke({ id })).rejects.toMatchObject(
    {
      code: "NOT_FOUND",
    },
  );
  const [row] = await db.select().from(apiTokens).where(eq(apiTokens.id, id));
  expect(row?.revokedAt).toBeNull();
});

test("token names are required and short", async () => {
  const user = await createUser();
  await expect(
    callerFor(user.id).tokens.create({ name: " " }),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
  });
  await expect(
    callerFor(user.id).tokens.create({ name: "x".repeat(65) }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
});
