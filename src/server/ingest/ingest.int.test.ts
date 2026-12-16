import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { POST as postLogs } from "~/app/api/otlp/v1/logs/route";
import { POST as postMetrics } from "~/app/api/otlp/v1/metrics/route";
import { dumpAllRows, resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import {
  codexLogsPayload,
  logsPayload,
  metricsPayload,
  type CodexEvent,
  type LogEvent,
} from "../../../tests/helpers/otlp";
import { callerFor } from "../../../tests/helpers/trpc";
import { db } from "~/server/db";
import {
  apiTokens,
  dailyActivity,
  dailyScores,
  ingestRateLimits,
  ingestSessions,
  sources,
} from "~/server/db/schema";
import { INGEST_REQUESTS_PER_MINUTE } from "~/server/ingest/rate-limit";

beforeEach(async () => {
  await resetDb();
  // Events must fall inside the accepted window, so pin the clock near T.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-11T00:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

async function userWithToken(timezone = "UTC") {
  const user = await createUser({ timezone });
  const { token } = await callerFor(user.id).tokens.create({ name: "test" });
  return { user, token };
}

function request(
  path: string,
  body: unknown,
  {
    token,
    headers = {},
  }: { token?: string; headers?: Record<string, string> } = {},
) {
  return new Request(`http://localhost/api/otlp/v1/${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body:
      typeof body === "string"
        ? body
        : body instanceof Uint8Array
          ? new Uint8Array(body)
          : JSON.stringify(body),
  });
}

const T = "2026-03-10T09:15:00.000Z";
const prompt = (sequence: number, length: number, timestamp = T): LogEvent => ({
  name: "user_prompt",
  timestamp,
  sequence,
  attributes: { prompt_length: length },
});

async function activity(userId: string) {
  return db
    .select()
    .from(dailyActivity)
    .where(eq(dailyActivity.userId, userId));
}

describe("auth and format", () => {
  test("rejects a missing or unknown token", async () => {
    expect((await postLogs(request("logs", logsPayload([])))).status).toBe(401);
    expect(
      (
        await postLogs(
          request("logs", logsPayload([]), { token: "prxmpt_nope" }),
        )
      ).status,
    ).toBe(401);
  });

  test("rejects a revoked token", async () => {
    const user = await createUser();
    const { token, id } = await callerFor(user.id).tokens.create({ name: "x" });
    await callerFor(user.id).tokens.revoke({ id });
    expect(
      (await postLogs(request("logs", logsPayload([]), { token }))).status,
    ).toBe(401);
  });

  test("answers protobuf with 415 and says how to switch to JSON", async () => {
    const { token } = await userWithToken();
    const res = await postLogs(
      request("logs", new Uint8Array([1, 2, 3]), {
        token,
        headers: { "content-type": "application/x-protobuf" },
      }),
    );
    expect(res.status).toBe(415);
    expect(await res.text()).toContain("OTEL_EXPORTER_OTLP_PROTOCOL=http/json");
  });

  test("rejects a body that isn't JSON", async () => {
    const { token } = await userWithToken();
    expect(
      (await postLogs(request("logs", "{not json", { token }))).status,
    ).toBe(400);
  });

  test("a token over its rate limit gets 429 with Retry-After and nothing is stored", async () => {
    const { user, token } = await userWithToken();
    const [row] = await db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.userId, user.id));
    await db.insert(ingestRateLimits).values({
      tokenId: row!.id,
      windowStart: new Date("2026-03-11T00:00:00.000Z"),
      count: INGEST_REQUESTS_PER_MINUTE,
    });

    const res = await postLogs(
      request("logs", logsPayload([prompt(0, 120)]), { token }),
    );

    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await activity(user.id)).toEqual([]);
  });

  test("accepts gzip-compressed JSON", async () => {
    const { user, token } = await userWithToken();
    const body = gzipSync(JSON.stringify(logsPayload([prompt(0, 80)])));
    const res = await postLogs(
      request("logs", new Uint8Array(body), {
        token,
        headers: { "content-encoding": "gzip" },
      }),
    );
    expect(res.status).toBe(200);
    expect((await activity(user.id))[0]?.prompts_substantive).toBe(1);
  });
});

describe("body size", () => {
  const LIMIT = 5 * 1024 * 1024;

  test("a small gzip body that expands past the limit is refused with 413", async () => {
    const { user, token } = await userWithToken();
    // Valid JSON, padded with whitespace: ~6 MiB unzipped, a few KiB zipped.
    const json =
      JSON.stringify(logsPayload([prompt(0, 120)])) +
      " ".repeat(LIMIT + 1024 * 1024);
    const zipped = gzipSync(json);
    expect(zipped.length).toBeLessThan(64 * 1024);

    const res = await postLogs(
      request("logs", new Uint8Array(zipped), {
        token,
        headers: { "content-encoding": "gzip" },
      }),
    );

    expect(res.status).toBe(413);
    expect(await activity(user.id)).toEqual([]);
  });

  test("a body over the limit without a content-length header is refused with 413", async () => {
    const { token } = await userWithToken();
    const chunk = new Uint8Array(1024 * 1024).fill(32);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 6) controller.enqueue(chunk);
        else controller.close();
      },
    });
    const req = new Request("http://localhost/api/otlp/v1/logs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body,
      duplex: "half",
    } as RequestInit);

    expect((await postLogs(req)).status).toBe(413);
  });
});

describe("logs", () => {
  test("rolls a batch into one daily row per source and scores the day", async () => {
    const { user, token } = await userWithToken();
    const payload = logsPayload([
      prompt(0, 120),
      prompt(1, 5),
      { name: "tool_result", timestamp: T, sequence: 2 },
      { name: "tool_result", timestamp: T, sequence: 3 },
      {
        name: "api_request",
        timestamp: T,
        sequence: 4,
        attributes: {
          model: "claude-opus-5-5",
          input_tokens: 1000,
          output_tokens: 200,
        },
      },
    ]);

    const res = await postLogs(request("logs", payload, { token }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
    const [row] = await activity(user.id);
    expect(row).toMatchObject({
      localDate: "2026-03-10",
      prompts_substantive: 1,
      prompts_short: 1,
      tool_calls: 2,
      tokensIn: 1000,
      tokensOut: 200,
      models: { "claude-opus-5-5": 1 },
    });
    const [source] = await db
      .select()
      .from(sources)
      .where(eq(sources.userId, user.id));
    expect(source).toMatchObject({ kind: "claude_code", label: "Claude Code" });
    expect(source?.lastSyncedAt).toBeInstanceOf(Date);
    const scores = await db
      .select()
      .from(dailyScores)
      .where(eq(dailyScores.userId, user.id));
    expect(scores).toHaveLength(1);
  });

  test("a replayed batch is not counted twice", async () => {
    const { user, token } = await userWithToken();
    const payload = logsPayload([prompt(0, 120), prompt(1, 120)]);

    await postLogs(request("logs", payload, { token }));
    const replay = await postLogs(request("logs", payload, { token }));

    expect(replay.status).toBe(200);
    expect((await activity(user.id))[0]?.prompts_substantive).toBe(2);
  });

  test("a duplicate inside one batch is counted once", async () => {
    const { user, token } = await userWithToken();
    await postLogs(
      request("logs", logsPayload([prompt(0, 120), prompt(0, 120)]), { token }),
    );
    expect((await activity(user.id))[0]?.prompts_substantive).toBe(1);
  });

  test("buckets events by the user's time zone", async () => {
    const { user, token } = await userWithToken("Australia/Sydney");
    await postLogs(
      request(
        "logs",
        logsPayload([prompt(0, 120, "2026-03-10T20:00:00.000Z")]),
        { token },
      ),
    );
    expect((await activity(user.id))[0]?.localDate).toBe("2026-03-11");
  });

  test("adds model counts across batches", async () => {
    const { user, token } = await userWithToken();
    const api = (sequence: number, model: string): LogEvent => ({
      name: "api_request",
      timestamp: T,
      sequence,
      attributes: { model, input_tokens: 1, output_tokens: 1 },
    });
    await postLogs(
      request("logs", logsPayload([api(0, "opus"), api(1, "opus")]), { token }),
    );
    await postLogs(
      request("logs", logsPayload([api(2, "opus"), api(3, "haiku")]), {
        token,
      }),
    );
    expect((await activity(user.id))[0]?.models).toEqual({ opus: 3, haiku: 1 });
  });
});

describe("metrics", () => {
  const window = {
    start: "2026-03-10T09:14:00.000Z",
    end: "2026-03-10T09:15:00.000Z",
  };

  test("adds session starts and active minutes, once per data point", async () => {
    const { user, token } = await userWithToken();
    const payload = metricsPayload([
      { name: "claude_code.session.count", value: 1, ...window },
      {
        name: "claude_code.active_time.total",
        value: 120,
        ...window,
        attributes: { type: "cli" },
      },
    ]);

    await postMetrics(request("metrics", payload, { token }));
    await postMetrics(request("metrics", payload, { token }));

    const [row] = await activity(user.id);
    expect(row).toMatchObject({ agent_sessions: 1, agent_active_min: 2 });
  });
});

describe("real Claude Code 2.1.332 output", () => {
  // Captured from `claude -p` with OTEL_EXPORTER_OTLP_PROTOCOL=http/json,
  // with account, session and request ids replaced by fake values.
  const batches = JSON.parse(
    readFileSync("tests/fixtures/claude-code-2.1.332.json", "utf8"),
  ) as { path: "logs" | "metrics"; body: unknown }[];

  test("one short agent session rolls up to the expected counts", async () => {
    vi.setSystemTime(new Date("2026-12-14T09:00:00.000Z"));
    const { user, token } = await userWithToken();
    for (const { path, body } of batches) {
      const post = path === "logs" ? postLogs : postMetrics;
      expect((await post(request(path, body, { token }))).status).toBe(200);
    }

    const rows = await activity(user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      localDate: "2026-12-14",
      prompts_substantive: 1, // prompt_length arrives as the string "70"
      prompts_short: 0,
      agent_sessions: 1,
      tool_calls: 1,
      tokensIn: 1191,
      tokensOut: 93,
      models: { "claude-haiku-5-5": 1, "claude-opus-5-5": 2 },
    });
    expect(rows[0]?.agent_active_min).toBeCloseTo(3.794 / 60);
  });
});

describe("real Codex 0.178.0 output", () => {
  // Captured from `codex exec` against a fake model server: one prompt, one
  // shell command, two responses. The host name and ids were replaced.
  const body = JSON.parse(
    readFileSync("tests/fixtures/codex-0.178.0.json", "utf8"),
  ) as unknown;

  test("one short session rolls up to the expected counts, once", async () => {
    vi.setSystemTime(new Date("2026-12-16T09:00:00.000Z"));
    const { user, token } = await userWithToken();
    for (let i = 0; i < 2; i++) {
      const res = await postLogs(request("logs", body, { token }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({});
    }

    const rows = await activity(user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      localDate: "2026-12-16",
      prompts_substantive: 1,
      prompts_short: 0,
      agent_sessions: 1,
      tool_calls: 1,
      tokensIn: 400, // two responses, 1200 input each with 1000 cached
      tokensOut: 100,
      models: { "gpt-5-codex": 2 },
    });
    expect(rows[0]!.agent_active_min).toBeGreaterThan(0);
    expect(rows[0]!.agent_active_min).toBeLessThan(0.01);

    const [source] = await db.select().from(sources);
    expect(source).toMatchObject({ kind: "codex", label: "Codex" });
  });
});

describe("Codex sessions", () => {
  const CONVERSATION = "00000000-0000-7000-8000-0000000000aa";
  const tool = (timestamp: string, conversationId = CONVERSATION) =>
    ({
      name: "tool_result",
      timestamp,
      conversationId,
      attributes: { call_id: timestamp },
    }) satisfies CodexEvent;
  const send = async (token: string, ...events: CodexEvent[]) => {
    const res = await postLogs(
      request("logs", codexLogsPayload(events), { token }),
    );
    expect(res.status).toBe(200);
  };

  test("active time carries on across batches, and a replay adds none", async () => {
    const { user, token } = await userWithToken();
    await send(token, tool("2026-03-10T09:00:00.000Z"));
    await send(token, tool("2026-03-10T09:03:00.000Z"));
    await send(token, tool("2026-03-10T09:03:00.000Z"));
    await send(token, tool("2026-03-10T10:00:00.000Z"));
    expect(await activity(user.id)).toMatchObject([
      { agent_sessions: 1, agent_active_min: 8, tool_calls: 3 },
    ]);
  });

  test("batches arriving at once count the session and its time once", async () => {
    const { user, token } = await userWithToken();
    await Promise.all(
      [0, 1, 2, 3, 4].map((m) =>
        send(token, tool(`2026-03-10T09:0${m}:00.000Z`)),
      ),
    );
    const [row] = await activity(user.id);
    expect(row).toMatchObject({ agent_sessions: 1, tool_calls: 5 });
    expect(row!.agent_active_min).toBeLessThanOrEqual(4);
  });

  test("a session running past midnight counts on its first day, its time on each", async () => {
    const { user, token } = await userWithToken("Asia/Kolkata");
    await send(
      token,
      tool("2026-03-09T18:28:00.000Z"), // 23:58 in Kolkata
      tool("2026-03-09T18:32:00.000Z"), // 00:02 the next day
    );
    const rows = await activity(user.id);
    expect(
      rows
        .map((r) => [r.localDate, r.agent_sessions, r.agent_active_min])
        .sort(),
    ).toEqual([
      ["2026-03-09", 1, 0],
      ["2026-03-10", 0, 4],
    ]);
  });

  test("two people's sessions with the same id stay apart", async () => {
    const a = await userWithToken();
    const b = await userWithToken();
    await send(a.token, tool("2026-03-10T09:00:00.000Z"));
    await send(b.token, tool("2026-03-10T09:04:00.000Z"));
    expect(await activity(b.user.id)).toMatchObject([
      { agent_sessions: 1, agent_active_min: 0 },
    ]);
  });

  test("the session id is stored hashed, and forgotten after 30 idle days", async () => {
    const { token } = await userWithToken();
    vi.setSystemTime(new Date("2026-02-01T00:00:00.000Z"));
    await send(token, tool("2026-01-31T09:00:00.000Z"));
    expect(await dumpAllRows()).not.toContain(CONVERSATION);
    const [old] = await db.select().from(ingestSessions);

    vi.setSystemTime(new Date("2026-03-11T00:00:00.000Z"));
    await send(token, tool("2026-03-10T09:00:00.000Z", "another"));
    const left = await db.select().from(ingestSessions);
    expect(left).toHaveLength(1);
    expect(left[0]!.key).not.toBe(old!.key);
  });
});

describe("limits", () => {
  const window = {
    start: "2026-03-10T09:14:00.000Z",
    end: "2026-03-10T09:15:00.000Z",
  };
  const active = (seconds: number, end: string) =>
    metricsPayload([
      {
        name: "claude_code.active_time.total",
        value: seconds,
        start: window.start,
        end,
      },
    ]);

  test("clamps a day's total to its daily limit", async () => {
    const { user, token } = await userWithToken();
    await postMetrics(
      request("metrics", active(60_000, window.end), { token }),
    );
    await postMetrics(
      request("metrics", active(60_000, "2026-03-10T09:16:00.000Z"), { token }),
    );
    expect((await activity(user.id))[0]?.agent_active_min).toBe(1_440);
  });

  test("clamps a single oversized value", async () => {
    const { user, token } = await userWithToken();
    await postLogs(
      request(
        "logs",
        logsPayload([
          {
            name: "api_request",
            timestamp: T,
            sequence: 0,
            attributes: {
              model: "m",
              input_tokens: 5_000_000_000,
              output_tokens: 1,
            },
          },
        ]),
        { token },
      ),
    );
    expect((await activity(user.id))[0]?.tokensIn).toBe(2_000_000_000);
  });

  test("never lowers a stored total", async () => {
    const { user, token } = await userWithToken();
    const [source] = await db
      .insert(sources)
      .values({ userId: user.id, kind: "claude_code", label: "Claude Code" })
      .returning();
    await db.insert(dailyActivity).values({
      userId: user.id,
      sourceId: source!.id,
      localDate: "2026-03-10",
      tokensIn: 3_000_000_000, // above today's limit, stored before it existed
    });

    await postLogs(
      request(
        "logs",
        logsPayload([
          {
            name: "api_request",
            timestamp: T,
            sequence: 0,
            attributes: { model: "m", input_tokens: 5, output_tokens: 1 },
          },
        ]),
        { token },
      ),
    );

    expect((await activity(user.id))[0]?.tokensIn).toBe(3_000_000_000);
  });

  test("invalid values are rejected without touching totals", async () => {
    const { user, token } = await userWithToken();
    const res = await postLogs(
      request(
        "logs",
        logsPayload([
          prompt(0, 120),
          {
            name: "api_request",
            timestamp: T,
            sequence: 1,
            attributes: { model: "m", input_tokens: -500, output_tokens: 1 },
          },
        ]),
        { token },
      ),
    );
    expect(res.status).toBe(200);
    expect((await activity(user.id))[0]).toMatchObject({
      prompts_substantive: 1,
      tokensIn: 0,
    });
  });
});

describe("partial success", () => {
  test("logs outside the time window are dropped and reported, not a 500", async () => {
    const { user, token } = await userWithToken();
    const res = await postLogs(
      request(
        "logs",
        logsPayload([
          prompt(0, 120),
          prompt(1, 120, "2026-03-13T00:00:00.000Z"), // two days ahead
          prompt(2, 120, "2024-01-01T00:00:00.000Z"), // past the 365-day window
        ]),
        { token },
      ),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      partialSuccess: {
        rejectedLogRecords: "2",
        errorMessage: expect.stringContaining(
          "2 log records rejected",
        ) as unknown,
      },
    });
    expect((await activity(user.id))[0]?.prompts_substantive).toBe(1);
  });

  test("metric points report rejectedDataPoints", async () => {
    const { token } = await userWithToken();
    const res = await postMetrics(
      request(
        "metrics",
        metricsPayload([
          { name: "claude_code.session.count", value: -1, start: T, end: T },
        ]),
        { token },
      ),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      partialSuccess: { rejectedDataPoints: "1" },
    });
  });
});

describe("privacy", () => {
  test("no prompt, response, tool input, command, file content or email is stored", async () => {
    const { token } = await userWithToken();
    const MARK = "PRIVATE-MARKER-7f3a";
    const resource = {
      "service.name": "claude-code",
      "user.email": `${MARK}@example.com`,
      "host.name": `${MARK}-host`,
    };

    await postLogs(
      request(
        "logs",
        logsPayload(
          [
            {
              name: "user_prompt",
              timestamp: T,
              sequence: 0,
              attributes: {
                prompt_length: 80,
                prompt: `${MARK} prompt`,
                prompt_text: `${MARK} prompt`,
                command_name: `${MARK}-cmd`,
                "user.email": `${MARK}@example.com`,
              },
            },
            {
              name: "assistant_response",
              timestamp: T,
              sequence: 1,
              attributes: { response: `${MARK} response`, response_length: 10 },
            },
            {
              name: "tool_result",
              timestamp: T,
              sequence: 2,
              attributes: {
                tool_name: "Bash",
                tool_input: `cat ${MARK}.txt`,
                tool_parameters: JSON.stringify({
                  command: `echo ${MARK}`,
                  full_command: MARK,
                }),
                error: `${MARK} not found`,
              },
            },
            {
              name: "api_request_body",
              timestamp: T,
              sequence: 3,
              attributes: { body: `{"file":"${MARK}"}` },
            },
            {
              name: "api_request",
              timestamp: T,
              sequence: 4,
              attributes: {
                model: "claude-opus-5-5",
                input_tokens: 5,
                output_tokens: 5,
              },
            },
          ],
          resource,
        ),
        { token },
      ),
    );
    await postMetrics(
      request(
        "metrics",
        metricsPayload(
          [
            {
              name: "claude_code.session.count",
              value: 1,
              start: T,
              end: T,
              attributes: { "user.email": `${MARK}@example.com` },
            },
          ],
          resource,
        ),
        { token },
      ),
    );

    const everything = await dumpAllRows();
    expect(everything).toContain("prompts_substantive"); // the dump did read the activity rows
    expect(everything).not.toContain(MARK);
  });
});
