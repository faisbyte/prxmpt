import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";

import { resetDb } from "../../../tests/helpers/db";
import { db } from "~/server/db";
import { users } from "~/server/db/schema";

beforeEach(resetDb);

test("migrations create the users table in the test database", async () => {
  await db.insert(users).values({ id: "u1", name: "Ada" });
  const [row] = await db.select().from(users).where(eq(users.id, "u1"));
  expect(row?.name).toBe("Ada");
});
