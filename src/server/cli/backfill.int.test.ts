import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { POST as postBackfill } from "~/app/api/cli/backfill/route";
import { POST as postLogs } from "~/app/api/otlp/v1/logs/route";
import { db } from "~/server/db";
import { dailyActivity, dailyScores, sources } from "~/server/db/schema";
import { resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import { logsPayload } from "../../../tests/helpers/otlp";
import { callerFor } from "../../../tests/helpers/trpc";

beforeEach(async () => {
  await resetDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-11T12:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

async function userWithToken(timezone = "UTC") {
  const user = await createUser({ timezone });
  const { token } = await callerFor(user.id).tokens.create({ name: "cli" });
  return { user, token };
}

const day = (date: string, overrides: Record<string, unknown> = {}) => ({
  date,
  prompts_substantive: 4,
  prompts_short: 1,
  agent_sessions: 1,
  agent_active_min: 30,
  tool_calls: 20,
  tokens_in: 1000,
  tokens_out: 200,
  models: { "claude-opus-5-5": 6 },
  ...overrides,
});

function backfill(token: string, body: unknown) {
  return postBackfill(
    new Request("http://localhost/api/cli/backfill", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    }),
  );
}

function otelPrompt(token: string, timestamp: string, sequence: number) {
  return postLogs(
    new Request("http://localhost/api/otlp/v1/logs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(
        logsPayload([
          {
            name: "user_prompt",
            timestamp,
            sequence,
            sessionId: "s1",
            attributes: { prompt_length: 80 },
          },
        ]),
      ),
    }),
  );
}

const rows = (userId: string) =>
  db
    .select()
    .from(dailyActivity)
    .where(eq(dailyActivity.userId, userId))
    .orderBy(dailyActivity.localDate);

describe("backfill", () => {
  test("stores days as backfilled rows and scores them", async () => {
    const { user, token } = await userWithToken();
    const res = await backfill(token, {
      source: "claude_code",
      days: [day("2026-03-09"), day("2026-03-10")],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ stored: 2, skipped: [] });

    const stored = await rows(user.id);
    expect(stored.map((r) => r.localDate)).toEqual([
      "2026-03-09",
      "2026-03-10",
    ]);
    expect(stored[0]).toMatchObject({
      prompts_substantive: 4,
      prompts_short: 1,
      agent_sessions: 1,
      agent_active_min: 30,
      tool_calls: 20,
      tokensIn: 1000,
      tokensOut: 200,
      models: { "claude-opus-5-5": 6 },
      fromOtel: false,
    });
    const scores = await db
      .select()
      .from(dailyScores)
      .where(eq(dailyScores.userId, user.id));
    expect(scores).toHaveLength(2);
  });

  test("running it again with the same history changes nothing", async () => {
    const { user, token } = await userWithToken();
    const body = { source: "claude_code", days: [day("2026-03-10")] };
    await backfill(token, body);
    const before = await rows(user.id);
    await backfill(token, body);
    const after = await rows(user.id);
    expect(after.map(({ updatedAt: _, ...r }) => r)).toEqual(
      before.map(({ updatedAt: _, ...r }) => r),
    );
  });

  test("a later run replaces its own numbers instead of adding to them", async () => {
    const { user, token } = await userWithToken();
    await backfill(token, { source: "claude_code", days: [day("2026-03-10")] });
    await backfill(token, {
      source: "claude_code",
      days: [day("2026-03-10", { prompts_substantive: 9, models: { m: 1 } })],
    });
    const [row] = await rows(user.id);
    expect(row!.prompts_substantive).toBe(9);
    expect(row!.models).toEqual({ m: 1 });
  });

  test("days that already have live OTel data are left alone", async () => {
    const { user, token } = await userWithToken();
    expect(
      (await otelPrompt(token, "2026-03-10T09:00:00.000Z", 1)).status,
    ).toBe(200);

    const res = await backfill(token, {
      source: "claude_code",
      days: [day("2026-03-09"), day("2026-03-10", { prompts_substantive: 50 })],
    });
    expect(await res.json()).toEqual({ stored: 1, skipped: ["2026-03-10"] });

    const live = (await rows(user.id)).find(
      (r) => r.localDate === "2026-03-10",
    )!;
    expect(live.prompts_substantive).toBe(1);
    expect(live.fromOtel).toBe(true);
  });

  test("OTel events after a backfill add to it, and later backfills leave the day alone", async () => {
    const { user, token } = await userWithToken();
    // History up to 11:00: 4 prompts. Then OTel reports one at 11:30.
    await backfill(token, { source: "claude_code", days: [day("2026-03-11")] });
    await otelPrompt(token, "2026-03-11T11:30:00.000Z", 1);

    let [row] = await rows(user.id);
    expect(row!.prompts_substantive).toBe(5);
    expect(row!.fromOtel).toBe(true);

    // A second backfill now sees all 5 locally; counting it would double up.
    const res = await backfill(token, {
      source: "claude_code",
      days: [day("2026-03-11", { prompts_substantive: 5 })],
    });
    expect(await res.json()).toEqual({ stored: 0, skipped: ["2026-03-11"] });
    [row] = await rows(user.id);
    expect(row!.prompts_substantive).toBe(5);
  });

  test("sources are kept apart: Codex history doesn't touch Claude Code's live day", async () => {
    const { user, token } = await userWithToken();
    await otelPrompt(token, "2026-03-10T09:00:00.000Z", 1);
    const res = await backfill(token, {
      source: "codex",
      days: [day("2026-03-10")],
    });
    expect(await res.json()).toEqual({ stored: 1, skipped: [] });
    const list = await db
      .select({
        kind: sources.kind,
        label: sources.label,
        synced: sources.lastSyncedAt,
      })
      .from(sources)
      .where(eq(sources.userId, user.id))
      .orderBy(sources.kind);
    expect(list).toEqual([
      {
        kind: "claude_code",
        label: "Claude Code",
        synced: expect.any(Date) as Date,
      },
      { kind: "codex", label: "Codex", synced: null },
    ]);
  });

  test("counts are clamped to the daily limits", async () => {
    const { user, token } = await userWithToken();
    await backfill(token, {
      source: "claude_code",
      days: [day("2026-03-10", { agent_active_min: 5000 })],
    });
    const [row] = await rows(user.id);
    expect(row!.agent_active_min).toBe(1440);
  });

  test.each([
    ["an extra field", { prompt: "write me a poem" }],
    ["a negative count", { prompts_short: -1 }],
    ["a fractional prompt count", { prompts_short: 1.5 }],
    ["a malformed date", { date: "2026-3-10" }],
    ["a date in the future", { date: "2026-03-12" }],
    ["a date older than a year", { date: "2025-03-11" }],
    ["a model name with control characters", { models: { "a\nb": 1 } }],
  ])("a body with %s is refused and nothing is stored", async (_, override) => {
    const { user, token } = await userWithToken();
    const res = await backfill(token, {
      source: "claude_code",
      days: [day("2026-03-10", override)],
    });
    expect(res.status).toBe(400);
    expect(await rows(user.id)).toHaveLength(0);
  });

  test("a body over 1 MiB is refused before it is read whole", async () => {
    const { token } = await userWithToken();
    const res = await backfill(token, {
      source: "claude_code",
      days: [],
      padding: "x".repeat(2 * 1024 * 1024),
    });
    expect(res.status).toBe(413);
  });

  test("an unknown source is refused", async () => {
    const { token } = await userWithToken();
    const res = await backfill(token, { source: "cursor", days: [] });
    expect(res.status).toBe(400);
  });

  test("today is the user's today, not the server's", async () => {
    // 12:00 UTC on the 11th is already the 12th in Kiritimati.
    const { user, token } = await userWithToken("Pacific/Kiritimati");
    const res = await backfill(token, {
      source: "claude_code",
      days: [day("2026-03-12")],
    });
    expect(res.status).toBe(200);
    expect((await rows(user.id)).map((r) => r.localDate)).toEqual([
      "2026-03-12",
    ]);
  });

  test("without a token nothing happens", async () => {
    const res = await backfill("prxmpt_nope", {
      source: "claude_code",
      days: [day("2026-03-10")],
    });
    expect(res.status).toBe(401);
  });
});
