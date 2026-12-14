import { beforeEach, expect, test } from "vitest";

import { resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import { callerFor } from "../../../tests/helpers/trpc";
import { db } from "~/server/db";

import { takeRateLimit } from "./rate-limit";

beforeEach(resetDb);

async function tokenId() {
  const user = await createUser();
  return (await callerFor(user.id).tokens.create({ name: "t" })).id;
}

const at = (s: string) => new Date(`2026-03-10T09:00:${s}.000Z`);

test("allows the limit within a minute, then refuses with seconds to wait", async () => {
  const id = await tokenId();
  for (let i = 0; i < 3; i++) {
    expect((await takeRateLimit(db, id, at("10"), 3)).allowed).toBe(true);
  }
  expect(await takeRateLimit(db, id, at("15"), 3)).toEqual({
    allowed: false,
    retryAfterSeconds: 45,
  });
});

test("a new minute starts a new window", async () => {
  const id = await tokenId();
  for (let i = 0; i < 4; i++) await takeRateLimit(db, id, at("10"), 3);
  const next = new Date("2026-03-10T09:01:00.000Z");
  expect((await takeRateLimit(db, id, next, 3)).allowed).toBe(true);
});

test("each token has its own budget", async () => {
  const a = await tokenId();
  const b = await tokenId();
  for (let i = 0; i < 4; i++) await takeRateLimit(db, a, at("10"), 3);
  expect((await takeRateLimit(db, b, at("10"), 3)).allowed).toBe(true);
});
