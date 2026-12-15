// The CLI routes, like ingest, must never put request content in the
// database, spans or logs, including when a body is refused or a query fails.

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { POST as postBackfill } from "~/app/api/cli/backfill/route";
import { POST as startFlow } from "~/app/api/cli/device/code/route";
import { dumpAllRows, resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import { setUpLeakCapture } from "../../../tests/helpers/leaks";
import { callerFor } from "../../../tests/helpers/trpc";

import * as backfill from "./backfill";

vi.mock("./backfill", async (importOriginal) => {
  const actual = await importOriginal<typeof backfill>();
  return { ...actual, storeBackfill: vi.fn(actual.storeBackfill) };
});

const MARK = "LEAK-CANARY-7e2a";
const capture = setUpLeakCapture();

beforeEach(async () => {
  await resetDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-11T12:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

const day = {
  date: "2026-03-10",
  prompts_substantive: 1,
  prompts_short: 0,
  agent_sessions: 1,
  agent_active_min: 5,
  tool_calls: 2,
  tokens_in: 10,
  tokens_out: 5,
  models: { "claude-opus-5-5": 1 },
};

async function send(body: string) {
  const user = await createUser();
  const { token } = await callerFor(user.id).tokens.create({ name: "cli" });
  return postBackfill(
    new Request("http://localhost/api/cli/backfill", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body,
    }),
  );
}

function expectNoLeak(span: string) {
  expect(capture.spans()).toContain(span);
  expect(capture.spans()).not.toContain(MARK);
  expect(capture.output()).not.toContain(MARK);
}

test("a backfill carrying prompt text is refused and leaks nothing", async () => {
  const res = await send(
    JSON.stringify({
      source: "claude_code",
      days: [{ ...day, prompt: `${MARK} refactor this` }],
    }),
  );
  expect(res.status).toBe(400);
  expect(await res.text()).not.toContain(MARK);
  expect(await dumpAllRows()).not.toContain(MARK);
  expectNoLeak("cli backfill");
});

test("invalid JSON quoting prompt text leaks nothing", async () => {
  const res = await send(`{"source": "${MARK}" oops`);
  expect(res.status).toBe(400);
  expect(await res.text()).not.toContain(MARK);
  expectNoLeak("cli backfill");
});

test("a database error quoting the body leaks nothing", async () => {
  vi.mocked(backfill.storeBackfill).mockRejectedValueOnce(
    new Error(`Failed query: insert ... params: ${MARK}`),
  );
  const res = await send(
    JSON.stringify({ source: "claude_code", days: [day] }),
  );
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain(MARK);
  expect(capture.output()).toContain("CLI request failed");
  expectNoLeak("cli backfill");
});

test("a device name stays out of spans and logs", async () => {
  const res = await startFlow(
    new Request("http://localhost/api/cli/device/code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ device_name: MARK }),
    }),
  );
  expect(res.status).toBe(200);
  expectNoLeak("cli device.code");
});
