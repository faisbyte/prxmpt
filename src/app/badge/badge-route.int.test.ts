import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { GET } from "~/app/badge/[handle]/route";
import { resetDb } from "../../../tests/helpers/db";
import {
  addActivity,
  createSource,
  createUser,
} from "../../../tests/helpers/fixtures";
import { db } from "~/server/db";
import { recomputeUser } from "~/server/scoring/recompute";

beforeEach(async () => {
  await resetDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-10T12:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

const get = (path: string) =>
  GET(new Request(`https://aiusage.example${path}`), {
    params: Promise.resolve({ handle: path.split("/").at(-1)!.split("?")[0]! }),
  });

async function ada(isPublic = true) {
  const user = await createUser({ handle: "ada", isPublic });
  const source = await createSource(user.id);
  await addActivity(user.id, source.id, "2026-03-10", {
    prompts_substantive: 10,
  });
  await recomputeUser(db, user.id);
}

test("serves an SVG of the user's year with cache headers", async () => {
  await ada();
  const res = await get("/badge/ada.svg");

  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
  expect(res.headers.get("cache-control")).toMatch(/max-age=\d+/);
  const svg = await res.text();
  expect(svg).toContain("@ada");
  expect(svg).toContain("1-day streak");
  expect(svg).toContain("aiusage.example");
  expect(svg.match(/class="d4"/g)).toHaveLength(1);
});

test("?theme=dark serves the dark variant", async () => {
  await ada();
  const svg = await (await get("/badge/ada.svg?theme=dark")).text();
  expect(svg).toContain('fill="#0d1117"');
});

test("unknown and private profiles are 404s", async () => {
  await ada(false);
  expect((await get("/badge/ada.svg")).status).toBe(404);
  expect((await get("/badge/nobody.svg")).status).toBe(404);
});

test("the path must end in .svg", async () => {
  await ada();
  expect((await get("/badge/ada")).status).toBe(404);
});
