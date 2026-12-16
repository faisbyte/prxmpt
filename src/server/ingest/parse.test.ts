import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import {
  codexLogsPayload,
  logsPayload,
  metricsPayload,
  type CodexEvent,
} from "../../../tests/helpers/otlp";

import { parseLogs, parseMetrics } from "./parse";

const T = "2026-03-10T09:15:00.000Z";

// Events must fall inside the accepted window, so pin the clock near T.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-11T00:00:00.000Z"));
});
afterAll(() => vi.useRealTimers());

describe("parseLogs", () => {
  test("splits prompts at 40 characters", () => {
    const { events } = parseLogs(
      logsPayload([
        {
          name: "user_prompt",
          timestamp: T,
          sequence: 0,
          attributes: { prompt_length: 39 },
        },
        {
          name: "user_prompt",
          timestamp: T,
          sequence: 1,
          attributes: { prompt_length: 40 },
        },
      ]),
    );
    expect(events.map((e) => e.counts)).toEqual([
      { prompts_short: 1 },
      { prompts_substantive: 1 },
    ]);
  });

  test("counts tool results and API request tokens and model", () => {
    const { events } = parseLogs(
      logsPayload([
        {
          name: "tool_result",
          timestamp: T,
          sequence: 2,
          attributes: { tool_name: "Bash", success: "true" },
        },
        {
          name: "api_request",
          timestamp: T,
          sequence: 3,
          attributes: {
            model: "claude-opus-5-5",
            input_tokens: 1200,
            output_tokens: 340,
            cost_usd: 0.02,
          },
        },
      ]),
    );
    expect(events.map((e) => [e.counts, e.model])).toEqual([
      [{ tool_calls: 1 }, undefined],
      [{ tokensIn: 1200, tokensOut: 340 }, "claude-opus-5-5"],
    ]);
  });

  test("uses event.timestamp and tags the source", () => {
    const { events } = parseLogs(
      logsPayload([{ name: "tool_result", timestamp: T, sequence: 0 }]),
    );
    expect(events[0]).toMatchObject({ source: "claude_code", at: new Date(T) });
  });

  test("accepts the prefixed event name too", () => {
    const { events } = parseLogs(
      logsPayload([
        { name: "claude_code.tool_result", timestamp: T, sequence: 0 },
      ]),
    );
    expect(events[0]?.counts).toEqual({ tool_calls: 1 });
  });

  test("ignores events that carry no signal", () => {
    const { events, ignored } = parseLogs(
      logsPayload([
        { name: "tool_decision", timestamp: T, sequence: 0 },
        { name: "api_error", timestamp: T, sequence: 1 },
      ]),
    );
    expect(events).toEqual([]);
    expect(ignored).toBe(2);
  });

  test("ignores resources from unknown services", () => {
    const { events, ignored } = parseLogs(
      logsPayload([{ name: "user_prompt", timestamp: T, sequence: 0 }], {
        "service.name": "some-other-app",
      }),
    );
    expect(events).toEqual([]);
    expect(ignored).toBe(1);
  });

  test("the same event gets the same key; any identity change gives a new one", () => {
    const base = {
      name: "user_prompt",
      timestamp: T,
      sequence: 7,
      attributes: { prompt_length: 50 },
    };
    const key = (e: typeof base & { sessionId?: string }) =>
      parseLogs(logsPayload([e])).events[0]!.key;
    expect(key(base)).toBe(key(base));
    expect(key({ ...base, sequence: 8 })).not.toBe(key(base));
    expect(key({ ...base, timestamp: "2026-03-10T09:15:00.001Z" })).not.toBe(
      key(base),
    );
    expect(key({ ...base, sessionId: "other" })).not.toBe(key(base));
  });

  test("events carry counts only, never content", () => {
    const { events } = parseLogs(
      logsPayload([
        {
          name: "user_prompt",
          timestamp: T,
          sequence: 0,
          attributes: {
            prompt_length: 60,
            prompt: "SECRET PROMPT",
            prompt_text: "SECRET PROMPT",
          },
        },
        {
          name: "tool_result",
          timestamp: T,
          sequence: 1,
          attributes: {
            tool_input: "rm -rf SECRET",
            tool_parameters: '{"cmd":"SECRET"}',
            error: "SECRET",
          },
        },
      ]),
    );
    expect(JSON.stringify(events)).not.toContain("SECRET");
  });

  test("tolerates malformed input", () => {
    expect(parseLogs(null).events).toEqual([]);
    expect(parseLogs({ resourceLogs: "nope" }).events).toEqual([]);
    expect(
      parseLogs({ resourceLogs: [{ scopeLogs: [{ logRecords: [{}] }] }] })
        .events,
    ).toEqual([]);
  });
});

describe("parseMetrics", () => {
  const window = {
    start: "2026-03-10T09:14:00.000Z",
    end: "2026-03-10T09:15:00.000Z",
  };

  test("reads session starts and active seconds as minutes", () => {
    const { events } = parseMetrics(
      metricsPayload([
        {
          name: "claude_code.session.count",
          value: 1,
          ...window,
          attributes: { start_type: "fresh" },
        },
        {
          name: "claude_code.active_time.total",
          value: 90,
          ...window,
          attributes: { type: "cli" },
        },
        {
          name: "claude_code.active_time.total",
          value: 30.5,
          ...window,
          attributes: { type: "user" },
        },
      ]),
    );
    expect(events.map((e) => e.counts)).toEqual([
      { agent_sessions: 1 },
      { agent_active_min: 1.5 },
      { agent_active_min: 30.5 / 60 },
    ]);
    expect(events[0]?.at).toEqual(new Date(window.end));
  });

  test("accepts the temporality enum as a string", () => {
    const { events } = parseMetrics(
      metricsPayload([
        {
          name: "claude_code.session.count",
          value: 1,
          ...window,
          temporality: "AGGREGATION_TEMPORALITY_DELTA",
        },
      ]),
    );
    expect(events).toHaveLength(1);
  });

  test("ignores cumulative points and metrics we don't score", () => {
    const { events, ignored } = parseMetrics(
      metricsPayload([
        {
          name: "claude_code.session.count",
          value: 3,
          ...window,
          temporality: 2,
        },
        { name: "claude_code.cost.usage", value: 0.4, ...window },
        { name: "claude_code.lines_of_code.count", value: 12, ...window },
      ]),
    );
    expect(events).toEqual([]);
    expect(ignored).toBe(3);
  });

  test("keys depend on metric, attributes and time window", () => {
    const point = {
      name: "claude_code.active_time.total",
      value: 10,
      ...window,
      attributes: { type: "cli" },
    };
    const key = (p: typeof point) =>
      parseMetrics(metricsPayload([p])).events[0]!.key;
    expect(key(point)).toBe(key(point));
    expect(key({ ...point, attributes: { type: "user" } })).not.toBe(
      key(point),
    );
    expect(key({ ...point, end: "2026-03-10T09:16:00.000Z" })).not.toBe(
      key(point),
    );
  });
});

describe("validation", () => {
  const NOW = new Date("2026-03-11T00:00:00.000Z");
  const api = (
    sequence: number,
    input_tokens: number | string,
    output_tokens: number | string = 1,
  ) => ({
    name: "api_request",
    timestamp: T,
    sequence,
    attributes: { model: "m", input_tokens, output_tokens },
  });

  test.each([
    ["negative", -5],
    ["fractional", 1.5],
    ["non-numeric", "lots"],
    ["unsafe integer", "99999999999999999999"],
  ])("rejects an api_request with %s token counts", (_why, value) => {
    const result = parseLogs(
      logsPayload([api(0, value), api(1, 10, value)]),
      NOW,
    );
    expect(result.events).toEqual([]);
    expect(result.rejected).toBe(2);
  });

  test.each([
    ["negative", -1],
    ["non-numeric", "long"],
  ])("rejects a user_prompt with a %s prompt_length", (_why, value) => {
    const result = parseLogs(
      logsPayload([
        {
          name: "user_prompt",
          timestamp: T,
          sequence: 0,
          attributes: { prompt_length: value },
        },
      ]),
      NOW,
    );
    expect(result).toMatchObject({ events: [], rejected: 1 });
  });

  test("accepts numbers sent as strings, as Claude Code does for prompt_length", () => {
    const result = parseLogs(
      logsPayload([
        {
          name: "user_prompt",
          timestamp: T,
          sequence: 0,
          attributes: { prompt_length: "70" },
        },
      ]),
      NOW,
    );
    expect(result.events[0]?.counts).toEqual({ prompts_substantive: 1 });
  });

  const window = {
    start: "2026-03-10T09:14:00.000Z",
    end: "2026-03-10T09:15:00.000Z",
  };
  test.each([
    ["negative session count", "claude_code.session.count", -1],
    ["fractional session count", "claude_code.session.count", 1.5],
    ["negative active time", "claude_code.active_time.total", -30],
  ])("rejects a metric point with a %s", (_why, name, value) => {
    const result = parseMetrics(
      metricsPayload([{ name, value, ...window }]),
      NOW,
    );
    expect(result).toMatchObject({ events: [], rejected: 1 });
  });

  test("accepts fractional active seconds", () => {
    const result = parseMetrics(
      metricsPayload([
        { name: "claude_code.active_time.total", value: 3.794, ...window },
      ]),
      NOW,
    );
    expect(result.events).toHaveLength(1);
  });
});

describe("model names", () => {
  const api = (model: string) =>
    parseLogs(
      logsPayload([
        {
          name: "api_request",
          timestamp: T,
          sequence: 0,
          attributes: { model, input_tokens: 1, output_tokens: 1 },
        },
      ]),
    ).events[0];

  test("keeps ordinary model ids", () => {
    expect(api("claude-opus-5-5")?.model).toBe("claude-opus-5-5");
    expect(api("us.anthropic.claude-sonnet-5-5-v1:0")?.model).toBe(
      "us.anthropic.claude-sonnet-5-5-v1:0",
    );
  });

  test("drops names Postgres can't store or that are implausibly long, but still counts the request", () => {
    expect(api("bad\u0000name")?.model).toBeUndefined();
    expect(api("m".repeat(129))?.model).toBeUndefined();
    expect(api("bad\u0000name")?.counts).toEqual({ tokensIn: 1, tokensOut: 1 });
  });
});

describe("time window", () => {
  const NOW = new Date("2026-03-11T00:00:00.000Z");
  const at = (iso: string) =>
    parseLogs(
      logsPayload([{ name: "tool_result", timestamp: iso, sequence: 0 }]),
      NOW,
    );

  test("accepts events up to 24 hours ahead of the server clock", () => {
    expect(at("2026-03-11T23:59:00.000Z").events).toHaveLength(1);
  });

  test("rejects events more than 24 hours in the future", () => {
    expect(at("2026-03-12T00:01:00.000Z")).toMatchObject({
      events: [],
      rejected: 1,
    });
  });

  test("accepts events inside the 365-day window and rejects older ones", () => {
    expect(at("2025-03-12T00:00:00.000Z").events).toHaveLength(1);
    expect(at("2025-03-10T00:00:00.000Z")).toMatchObject({
      events: [],
      rejected: 1,
    });
  });

  test("rejects unparseable and out-of-range timestamps without throwing", () => {
    const payload = logsPayload([
      { name: "tool_result", timestamp: T, sequence: 0 },
    ]);
    const record = payload.resourceLogs[0]!.scopeLogs[0]!.logRecords[0]!;
    record.attributes = record.attributes.filter(
      (a) => a.key !== "event.timestamp",
    );
    record.timeUnixNano = "999999999999999999999999";
    record.observedTimeUnixNano = "999999999999999999999999";
    expect(parseLogs(payload, NOW)).toMatchObject({ events: [], rejected: 1 });

    const metrics = metricsPayload([
      { name: "claude_code.session.count", value: 1, start: T, end: T },
    ]);
    metrics.resourceMetrics[0]!.scopeMetrics[0]!.metrics[0]!.sum.dataPoints[0]!.timeUnixNano =
      "999999999999999999999999";
    expect(parseMetrics(metrics, NOW)).toMatchObject({
      events: [],
      rejected: 1,
    });
  });
});

test.each(["toString", "constructor", "__proto__"])(
  "a service named %s is not a source",
  (service) => {
    const { events } = parseMetrics(
      metricsPayload(
        [
          {
            name: "claude_code.session.count",
            value: 1,
            start: T,
            end: T,
          },
        ],
        { "service.name": service },
      ),
    );
    expect(events).toEqual([]);
  },
);

describe("parseLogs with Codex events", () => {
  const prompt = (length: number): CodexEvent => ({
    name: "user_prompt",
    timestamp: T,
    attributes: { prompt_length: String(length), prompt: "[REDACTED]" },
  });
  const completed = (
    attributes: CodexEvent["attributes"] = {
      input_token_count: "1200",
      output_token_count: "50",
      cached_token_count: 1000,
    },
  ): CodexEvent => ({
    name: "sse_event",
    timestamp: T,
    attributes: { "event.kind": "response.completed", ...attributes },
  });
  const tool = (callId: string): CodexEvent => ({
    name: "tool_result",
    timestamp: T,
    attributes: { call_id: callId, arguments: "{}", output: "x" },
  });
  const counts = (events: CodexEvent[]) =>
    parseLogs(codexLogsPayload(events)).events.map((e) => e.counts);

  test("splits prompts at 40 characters", () => {
    expect(counts([prompt(39), prompt(40)])).toEqual([
      { prompts_short: 1 },
      { prompts_substantive: 1 },
    ]);
  });

  test("counts tokens without cached input, and the model", () => {
    const { events } = parseLogs(codexLogsPayload([completed()]));
    expect(events).toMatchObject([
      {
        source: "codex",
        at: new Date(T),
        counts: { tokensIn: 200, tokensOut: 50 },
        model: "gpt-5-codex",
      },
    ]);
  });

  test("a missing cached count means none was cached, and it never goes negative", () => {
    expect(
      counts([
        completed({ input_token_count: "70", output_token_count: "5" }),
        completed({
          input_token_count: "70",
          output_token_count: "5",
          cached_token_count: 90,
        }),
      ]),
    ).toEqual([
      { tokensIn: 70, tokensOut: 5 },
      { tokensIn: 0, tokensOut: 5 },
    ]);
  });

  test("ignores the second response.completed event, which has no tokens", () => {
    const { events, ignored, rejected } = parseLogs(
      codexLogsPayload([completed({ duration_ms: "0" })]),
    );
    expect({ events, ignored, rejected }).toEqual({
      events: [],
      ignored: 1,
      rejected: 0,
    });
  });

  test("ignores other events, including conversation starts", () => {
    const { events, ignored } = parseLogs(
      codexLogsPayload([
        { name: "conversation_starts", timestamp: T },
        { name: "api_request", timestamp: T },
        { name: "tool_decision", timestamp: T },
      ]),
    );
    expect(events).toEqual([]);
    expect(ignored).toBe(3);
  });

  test("tool calls finishing in the same millisecond stay apart, and a replay doesn't", () => {
    const keys = (events: CodexEvent[]) =>
      parseLogs(codexLogsPayload(events)).events.map((e) => e.key);
    expect(new Set(keys([tool("a"), tool("b")])).size).toBe(2);
    expect(keys([tool("a")])).toEqual(keys([tool("a")]));
  });

  test("tags events with a hashed session, the same for one conversation", () => {
    const id = "00000000-0000-7000-8000-00000000000a";
    const { events } = parseLogs(
      codexLogsPayload([
        { ...prompt(50), conversationId: id },
        { ...tool("a"), conversationId: id },
        { ...tool("b"), conversationId: "another" },
      ]),
    );
    expect(events[0]!.session).toMatch(/^[0-9a-f]{64}$/);
    expect(events[1]!.session).toBe(events[0]!.session);
    expect(events[2]!.session).not.toBe(events[0]!.session);
  });

  test("rejects events with bad numbers or no conversation", () => {
    const { events, rejected } = parseLogs(
      codexLogsPayload([
        prompt(-1),
        completed({ input_token_count: "lots", output_token_count: "1" }),
        { ...prompt(50), conversationId: null },
      ]),
    );
    expect(events).toEqual([]);
    expect(rejected).toBe(3);
  });

  test.each([
    ["codex_cli_rs", "codex_otel"],
    ["codex_exec", "codex_otel.log_only"],
    ["Codex Desktop", "codex_otel.log_only"],
    ["a-client-with-its-own-name", "codex_otel.log_only"],
  ])("recognises Codex exporting as %s", (service, scope) => {
    const { events } = parseLogs(
      codexLogsPayload([prompt(50)], { service, scope }),
    );
    expect(events).toMatchObject([{ source: "codex" }]);
  });

  test("another tool can't count Codex events, nor Codex count Claude Code's", () => {
    expect(
      parseLogs(
        codexLogsPayload([prompt(50)], { service: "claude-code", scope: "x" }),
      ).events,
    ).toEqual([]);
    expect(
      parseLogs(
        logsPayload(
          [
            {
              name: "api_request",
              timestamp: T,
              sequence: 0,
              attributes: { input_tokens: 5 },
            },
          ],
          { "service.name": "codex_cli_rs" },
        ),
      ).events,
    ).toEqual([]);
  });
});
