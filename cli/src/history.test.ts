import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { readHistory } from "./history";

const MARK = "SECRET-PROMPT-91ab";
const LONG = `${MARK} please refactor the billing module and add tests`;
const TODAY = "2026-03-11";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prxmpt-history-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function write(path: string, lines: unknown[]) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    lines
      .map((l) => (typeof l === "string" ? l : JSON.stringify(l)))
      .join("\n") + "\n",
  );
}

let uuid = 0;
const base = (timestamp: string, sessionId = "s1") => ({
  uuid: `u${++uuid}`,
  timestamp,
  sessionId,
  isSidechain: false,
});
const prompt = (
  timestamp: string,
  content: unknown,
  extra = {},
  sessionId = "s1",
) => ({
  ...base(timestamp, sessionId),
  type: "user",
  message: { role: "user", content },
  ...extra,
});
const toolResults = (timestamp: string, n: number) => ({
  ...base(timestamp),
  type: "user",
  message: {
    role: "user",
    content: Array.from({ length: n }, (_, i) => ({
      type: "tool_result",
      tool_use_id: `t${i}`,
      content: `cat ${MARK}.env`,
    })),
  },
  toolUseResult: { stdout: MARK },
});
const assistant = (
  timestamp: string,
  id: string,
  usage: { input_tokens: number; output_tokens: number },
  model = "claude-opus-5-5",
) => ({
  ...base(timestamp),
  type: "assistant",
  requestId: `req_${id}`,
  message: {
    id,
    model,
    role: "assistant",
    content: [{ type: "text", text: MARK }],
    usage: { ...usage, cache_read_input_tokens: 999 },
  },
});

const claude = (opts: { timezone?: string; today?: string } = {}) =>
  readHistory("claude_code", root, {
    timezone: opts.timezone ?? "UTC",
    today: opts.today ?? TODAY,
  });

const only = async (p: ReturnType<typeof claude>) => {
  const { days } = await p;
  expect(days).toHaveLength(1);
  return days[0]!;
};

describe("Claude Code history", () => {
  test("counts typed prompts, split by length, and nothing else as a prompt", async () => {
    write("projects/-Users-ana-code/s1.jsonl", [
      prompt("2026-03-10T09:00:00.000Z", LONG),
      prompt("2026-03-10T09:01:00.000Z", "yes"),
      prompt("2026-03-10T09:02:00.000Z", [{ type: "text", text: LONG }]),
      prompt("2026-03-10T09:03:00.000Z", MARK, { isMeta: true }),
      prompt("2026-03-10T09:04:00.000Z", LONG, { isSidechain: true }),
      prompt(
        "2026-03-10T09:05:00.000Z",
        `<local-command-stdout>${MARK}</local-command-stdout>`,
      ),
      prompt("2026-03-10T09:06:00.000Z", "[Request interrupted by user]"),
      prompt("2026-03-10T09:07:00.000Z", LONG, { isCompactSummary: true }),
      toolResults("2026-03-10T09:08:00.000Z", 1),
    ]);
    const day = await only(claude());
    expect(day.prompts_substantive).toBe(2);
    expect(day.prompts_short).toBe(1);
  });

  test("counts every tool result, including several in one message", async () => {
    write("projects/p/s1.jsonl", [
      toolResults("2026-03-10T09:00:00.000Z", 3),
      toolResults("2026-03-10T09:01:00.000Z", 1),
    ]);
    expect((await only(claude())).tool_calls).toBe(4);
  });

  test("counts each API response once, with its final token counts", async () => {
    write("projects/p/s1.jsonl", [
      // One response written as two lines, the second with the final usage.
      assistant("2026-03-10T09:00:00.000Z", "msg_1", {
        input_tokens: 100,
        output_tokens: 5,
      }),
      assistant("2026-03-10T09:00:01.000Z", "msg_1", {
        input_tokens: 100,
        output_tokens: 40,
      }),
      assistant(
        "2026-03-10T09:02:00.000Z",
        "msg_2",
        { input_tokens: 50, output_tokens: 10 },
        "claude-sonnet-5-5",
      ),
      assistant(
        "2026-03-10T09:03:00.000Z",
        "msg_3",
        { input_tokens: 0, output_tokens: 0 },
        "<synthetic>",
      ),
    ]);
    const day = await only(claude());
    expect(day.models).toEqual({
      "claude-opus-5-5": 1,
      "claude-sonnet-5-5": 1,
    });
    expect(day.tokens_in).toBe(150);
    expect(day.tokens_out).toBe(50);
  });

  test("counts a session once, on the day it started", async () => {
    write("projects/p/s1.jsonl", [
      prompt("2026-03-09T23:50:00.000Z", LONG),
      prompt("2026-03-10T00:10:00.000Z", LONG),
    ]);
    write("projects/p/s2.jsonl", [
      prompt("2026-03-10T10:00:00.000Z", LONG, {}, "s2"),
    ]);
    const { days } = await claude();
    expect(days.map((d) => [d.date, d.agent_sessions])).toEqual([
      ["2026-03-09", 1],
      ["2026-03-10", 1],
    ]);
  });

  test("active time adds up the gaps in a session, at most five minutes each", async () => {
    write("projects/p/s1.jsonl", [
      prompt("2026-03-10T09:00:00.000Z", LONG),
      toolResults("2026-03-10T09:02:00.000Z", 1), // +2
      toolResults("2026-03-10T09:05:00.000Z", 1), // +3
      prompt("2026-03-10T11:00:00.000Z", LONG), // idle: +5
      toolResults("2026-03-10T11:00:30.000Z", 1), // +0.5
    ]);
    expect((await only(claude())).agent_active_min).toBe(10.5);
  });

  test("lines copied into a resumed session's file are counted once", async () => {
    const first = prompt("2026-03-10T09:00:00.000Z", LONG);
    const reply = assistant("2026-03-10T09:00:10.000Z", "msg_1", {
      input_tokens: 10,
      output_tokens: 10,
    });
    write("projects/p/s1.jsonl", [first, reply]);
    write("projects/p/s2.jsonl", [
      first,
      reply,
      prompt("2026-03-10T10:00:00.000Z", LONG),
    ]);
    const day = await only(claude());
    expect(day.prompts_substantive).toBe(2);
    expect(day.models).toEqual({ "claude-opus-5-5": 1 });
  });

  test("corrupt and half-written lines are skipped and counted", async () => {
    write("projects/p/s1.jsonl", [
      "{not json",
      prompt("2026-03-10T09:00:00.000Z", LONG),
      '{"type":"user","timestamp":"2026-03-10T09:',
      { type: "user", message: { content: LONG } },
      JSON.stringify(prompt("not a date", LONG)),
    ]);
    const result = await claude();
    expect(result.days).toHaveLength(1);
    expect(result.days[0]!.prompts_substantive).toBe(1);
    expect(result.skippedLines).toBe(2);
  });

  test("days follow the profile's time zone", async () => {
    write("projects/p/s1.jsonl", [
      prompt("2026-03-10T14:30:00.000Z", LONG), // 23:30 in Tokyo
      prompt("2026-03-10T15:30:00.000Z", LONG), // 00:30 on the 11th in Tokyo
    ]);
    const { days } = await claude({ timezone: "Asia/Tokyo" });
    expect(days.map((d) => [d.date, d.prompts_substantive])).toEqual([
      ["2026-03-10", 1],
      ["2026-03-11", 1],
    ]);
  });

  test("only the last 365 days are read, and nothing after today", async () => {
    write("projects/p/s1.jsonl", [
      prompt("2025-03-11T12:00:00.000Z", LONG),
      prompt("2025-03-12T12:00:00.000Z", LONG),
      prompt("2026-03-12T12:00:00.000Z", LONG),
    ]);
    expect((await claude()).days.map((d) => d.date)).toEqual(["2025-03-12"]);
  });

  test("reads sessions in nested folders", async () => {
    write("projects/p/s1/subagents/agent-1.jsonl", [
      toolResults("2026-03-10T09:00:00.000Z", 2),
    ]);
    expect((await only(claude())).tool_calls).toBe(2);
  });

  test("a missing folder is an empty history", async () => {
    expect(await claude()).toEqual({ days: [], files: 0, skippedLines: 0 });
  });

  test("a huge history is read line by line", { timeout: 30_000 }, async () => {
    const lines: unknown[] = [];
    for (let i = 0; i < 150_000; i++) {
      const at = new Date(
        Date.parse("2026-01-01T00:00:00.000Z") + i * 30_000,
      ).toISOString();
      lines.push(i % 2 ? toolResults(at, 1) : prompt(at, LONG));
    }
    // One enormous tool output, like a dumped log file.
    lines.push(toolResults("2026-03-10T09:00:00.000Z", 1));
    (
      lines.at(-1) as { toolUseResult: { stdout: string } }
    ).toolUseResult.stdout = "x".repeat(20_000_000);
    write("projects/p/big.jsonl", lines);

    const { days } = await claude();
    const total = (k: "prompts_substantive" | "tool_calls") =>
      days.reduce((n, d) => n + d[k], 0);
    expect(total("prompts_substantive")).toBe(75_000);
    expect(total("tool_calls")).toBe(75_001);
  });

  test("no prompt, tool or response text appears in what would be sent", async () => {
    write("projects/p/s1.jsonl", [
      prompt("2026-03-10T09:00:00.000Z", LONG),
      toolResults("2026-03-10T09:01:00.000Z", 2),
      assistant("2026-03-10T09:02:00.000Z", "msg_1", {
        input_tokens: 1,
        output_tokens: 1,
      }),
    ]);
    expect(JSON.stringify(await claude())).not.toContain(MARK);
  });
});

const event = (
  timestamp: string,
  type: string,
  payload: Record<string, unknown>,
) => ({
  timestamp,
  type,
  payload,
});

const codex = (opts: { timezone?: string } = {}) =>
  readHistory("codex", root, {
    timezone: opts.timezone ?? "UTC",
    today: TODAY,
  });

describe("Codex history", () => {
  const session = (id: string, at: string, rest: unknown[]) => [
    event(at, "session_meta", {
      id,
      timestamp: at,
      cwd: "/Users/ana/code",
      instructions: MARK,
    }),
    event(at, "turn_context", { model: "gpt-5-codex", cwd: "/x" }),
    ...rest,
  ];

  test("counts typed prompts, tool calls, responses and the session", async () => {
    write("sessions/2026/03/10/rollout-a.jsonl", [
      ...session("c1", "2026-03-10T09:00:00.000Z", [
        event("2026-03-10T09:00:01.000Z", "response_item", {
          type: "message",
          role: "user",
          content: [{ type: "input_text", text: LONG }],
        }),
        event("2026-03-10T09:00:01.000Z", "event_msg", {
          type: "user_message",
          message: LONG,
          kind: "plain",
        }),
        event("2026-03-10T09:00:01.000Z", "event_msg", {
          type: "user_message",
          message: MARK,
          kind: "environment_context",
        }),
        event("2026-03-10T09:00:02.000Z", "event_msg", {
          type: "user_message",
          message: "go on",
        }),
        event("2026-03-10T09:01:00.000Z", "response_item", {
          type: "function_call",
          name: "shell",
          arguments: MARK,
          call_id: "1",
        }),
        event("2026-03-10T09:01:30.000Z", "response_item", {
          type: "custom_tool_call",
          name: "apply_patch",
          input: MARK,
          call_id: "2",
        }),
        event("2026-03-10T09:01:40.000Z", "response_item", {
          type: "function_call_output",
          call_id: "1",
          output: MARK,
        }),
        event("2026-03-10T09:02:00.000Z", "event_msg", {
          type: "token_count",
          info: {
            last_token_usage: {
              input_tokens: 1200,
              cached_input_tokens: 1000,
              output_tokens: 80,
            },
            total_token_usage: {
              input_tokens: 9999,
              cached_input_tokens: 0,
              output_tokens: 9999,
            },
          },
        }),
        event("2026-03-10T09:02:01.000Z", "event_msg", {
          type: "token_count",
          info: null,
        }),
        event("2026-03-10T09:03:00.000Z", "event_msg", {
          type: "agent_message",
          message: MARK,
        }),
      ]),
    ]);
    const { days } = await codex();
    expect(days).toEqual([
      {
        date: "2026-03-10",
        prompts_substantive: 1,
        prompts_short: 1,
        agent_sessions: 1,
        agent_active_min: 3,
        tool_calls: 2,
        tokens_in: 200,
        tokens_out: 80,
        models: { "gpt-5-codex": 1 },
      },
    ]);
    expect(JSON.stringify(days)).not.toContain(MARK);
  });

  test("reads archived sessions too, and counts a copied line once", async () => {
    const lines = session("c1", "2026-03-10T09:00:00.000Z", [
      event("2026-03-10T09:00:01.000Z", "event_msg", {
        type: "user_message",
        message: LONG,
      }),
    ]);
    write("sessions/2026/03/10/rollout-a.jsonl", lines);
    write("archived_sessions/rollout-a-copy.jsonl", lines);
    const { days } = await codex();
    expect(days.map((d) => [d.prompts_substantive, d.agent_sessions])).toEqual([
      [1, 1],
    ]);
  });

  test("days follow the profile's time zone, and corrupt lines are skipped", async () => {
    write("sessions/2026/03/10/rollout-a.jsonl", [
      ...session("c1", "2026-03-10T14:30:00.000Z", [
        event("2026-03-10T14:30:01.000Z", "event_msg", {
          type: "user_message",
          message: LONG,
        }),
        "{oops",
        event("2026-03-10T15:30:00.000Z", "event_msg", {
          type: "user_message",
          message: LONG,
        }),
      ]),
    ]);
    const result = await codex({ timezone: "Asia/Tokyo" });
    expect(result.days.map((d) => [d.date, d.prompts_substantive])).toEqual([
      ["2026-03-10", 1],
      ["2026-03-11", 1],
    ]);
    expect(result.skippedLines).toBe(1);
  });
});
