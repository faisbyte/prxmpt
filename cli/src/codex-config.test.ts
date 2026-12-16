import { parse } from "smol-toml";
import { describe, expect, test } from "vitest";

import { planCodex, undoCodex, type CodexPlan } from "./codex-config";

const ORIGIN = "https://prxmpt.example";
const TOKEN = "prxmpt_secret123";
const ours = { origin: ORIGIN, token: TOKEN };

const OUR_EXPORTER = {
  "otlp-http": {
    endpoint: `${ORIGIN}/api/otlp/v1/logs`,
    protocol: "json",
    headers: { authorization: `Bearer ${TOKEN}` },
  },
};

/** Everything prxmpt sets: the exporter, and less detail for it to send. */
const OURS = {
  exporter: OUR_EXPORTER,
  tool_result: { max_bytes: 0 },
  log_sse_deltas: false,
};

/** What prxmpt 0.1.0 wrote: the exporter alone. */
const FROM_0_1_0 = `# prxmpt:start (added by prxmpt connect; prxmpt disconnect removes it)
[otel]
exporter = { otlp-http = { endpoint = "${ORIGIN}/api/otlp/v1/logs", protocol = "json", headers = { authorization = "Bearer ${TOKEN}" } } }
# prxmpt:end
`;

function change(plan: CodexPlan) {
  if (plan.kind !== "change")
    throw new Error(`expected a change, got ${plan.kind}`);
  return plan;
}

const otelOf = (text: string) => parse(text).otel as Record<string, unknown>;

const EXISTING = `# my codex config
model = "gpt-5-codex"
approval_policy = "on-request"

[projects."/Users/ana/code"]
trust_level = "trusted"
`;

describe("planCodex", () => {
  test("a missing file gets an [otel] table with the prxmpt log exporter", () => {
    const plan = change(planCodex(null, ours));
    expect(otelOf(plan.text)).toEqual(OURS);
  });

  test("an existing file is kept byte for byte, with the table added at the end", () => {
    const plan = change(planCodex(EXISTING, ours));
    expect(plan.text.startsWith(EXISTING)).toBe(true);
    const doc = parse(plan.text);
    expect(doc.model).toBe("gpt-5-codex");
    expect(doc.projects).toEqual({
      "/Users/ana/code": { trust_level: "trusted" },
    });
    expect(doc.otel).toEqual(OURS);
  });

  test("an [otel] table without an exporter gets one, and keeps its other keys", () => {
    const text = `[otel]\nenvironment = "prod"\n\n[tui]\nnotifications = true\n`;
    const plan = change(planCodex(text, ours));
    expect(otelOf(plan.text)).toEqual({
      environment: "prod",
      ...OURS,
    });
    expect(parse(plan.text).tui).toEqual({ notifications: true });
  });

  test('exporter = "none" is replaced, and the line remembered', () => {
    const text = `[otel]\nexporter = "none" # off for now\nenvironment = "prod"\n`;
    const plan = change(planCodex(text, ours));
    expect(otelOf(plan.text)).toEqual({
      environment: "prod",
      ...OURS,
    });
    expect(plan.record.replaced).toBe('exporter = "none" # off for now');
  });

  test("running it again changes nothing", () => {
    const first = change(planCodex(EXISTING, ours));
    expect(planCodex(first.text, ours)).toEqual({
      kind: "unchanged",
      warnings: [],
    });
  });

  test("a new token rewrites prxmpt's block in place, without a second table", () => {
    const first = change(planCodex(EXISTING, ours));
    const plan = change(
      planCodex(first.text, { origin: ORIGIN, token: "prxmpt_new" }),
    );
    expect(plan.text.match(/prxmpt:start/g)).toHaveLength(1);
    expect(plan.text).not.toContain(TOKEN);
    expect(otelOf(plan.text).exporter).toEqual({
      "otlp-http": {
        ...OUR_EXPORTER["otlp-http"],
        headers: { authorization: "Bearer prxmpt_new" },
      },
    });
  });

  test.each([
    ["tool_result = { max_bytes = 100 }", "tool_result", { max_bytes: 100 }],
    ["log_sse_deltas = true", "log_sse_deltas", true],
  ])(
    "the user's own %s is kept, now and on the next run",
    (line, key, value) => {
      const first = change(planCodex(`[otel]\n${line}\n`, ours));
      expect(otelOf(first.text)).toEqual({ ...OURS, [key]: value });
      expect(planCodex(first.text, ours).kind).toBe("unchanged");
    },
  );

  test("settings added right after prxmpt's block are the user's own", () => {
    const text = `${FROM_0_1_0}environment = "prod"\nlog_sse_deltas = true\n`;
    const plan = change(planCodex(text, ours));
    expect(otelOf(plan.text)).toEqual({
      ...OURS,
      environment: "prod",
      log_sse_deltas: true,
    });
  });

  test("a tool_result table of the user's own is kept too", () => {
    const text = `[otel.tool_result]\nmax_bytes = 100\n`;
    const plan = planCodex(text, ours);
    // No [otel] header to add to, so it's left for the user rather than broken.
    expect(plan.kind).toBe("invalid");
  });

  test("a config from prxmpt 0.1.0 is brought up to date, and still counts as connected", () => {
    const before = `${EXISTING}\n${FROM_0_1_0}`;
    const plan = change(planCodex(before, ours));
    expect(plan.connected).toBe(true);
    expect(otelOf(plan.text)).toEqual(OURS);
    expect(plan.text.startsWith(EXISTING)).toBe(true);
    expect(undoCodex(plan.text, { spacer: "\n" }, { existed: true }).text).toBe(
      EXISTING,
    );
  });

  test("a config with another token doesn't count as connected", () => {
    const plan = change(
      planCodex(FROM_0_1_0, { origin: ORIGIN, token: "prxmpt_new" }),
    );
    expect(plan.connected).toBe(false);
  });

  test("another collector is a conflict, and its headers stay hidden", () => {
    const text = `[otel]\nexporter = { otlp-http = { endpoint = "https://otel.corp.example/v1/logs", protocol = "binary", headers = { "x-api-key" = "corp-secret" } } }\n`;
    const plan = planCodex(text, ours);
    expect(plan).toEqual({
      kind: "conflict",
      found: [
        "[otel] exporter sends logs to https://otel.corp.example/v1/logs",
      ],
    });
  });

  test("with replace, another collector's line is swapped out and remembered", () => {
    const line = `exporter = { otlp-grpc = { endpoint = "https://otel.corp.example:4317" } }`;
    const plan = change(
      planCodex(`[otel]\n${line}\n`, ours, { replace: true }),
    );
    expect(otelOf(plan.text).exporter).toEqual(OUR_EXPORTER);
    expect(plan.record.replaced).toBe(line);
  });

  test("an exporter spread over sub-tables can't be replaced automatically", () => {
    const text = `[otel.exporter.otlp-http]\nendpoint = "https://otel.corp.example/v1/logs"\n`;
    expect(planCodex(text, ours).kind).toBe("conflict");
    expect(planCodex(text, ours, { replace: true }).kind).toBe("invalid");
  });

  test("otel written as an inline table is left for the user to edit", () => {
    expect(planCodex(`otel = { environment = "prod" }\n`, ours).kind).toBe(
      "invalid",
    );
  });

  test("broken TOML is reported as invalid", () => {
    expect(planCodex(`model = "gpt-5\n`, ours).kind).toBe("invalid");
  });

  test("prompt logging is never switched on, and a warning is given if it's on", () => {
    const plan = change(planCodex(`[otel]\nlog_user_prompt = true\n`, ours));
    expect(plan.text.match(/log_user_prompt/g)).toHaveLength(1);
    expect(otelOf(plan.text).log_user_prompt).toBe(true);
    expect(plan.warnings).toEqual([
      "log_user_prompt is on, so Codex sends prompt text. prxmpt drops it on arrival, but it still leaves your machine.",
    ]);
    expect(change(planCodex(null, ours)).text).not.toContain("log_user_prompt");
  });
});

describe("undoCodex", () => {
  test.each([
    ["an appended table", EXISTING],
    ["an inserted exporter", `[otel]\nenvironment = "prod"\n`],
    ["a replaced line", `[otel]\nexporter = "none"\nenvironment = "prod"\n`],
    ["a file without a final newline", `model = "gpt-5-codex"`],
  ])("puts back the original exactly after %s", (_, original) => {
    const plan = change(planCodex(original, ours));
    expect(undoCodex(plan.text, plan.record, { existed: true })).toEqual({
      kind: "restored",
      text: original,
    });
  });

  test("keeps edits the user made elsewhere in the file", () => {
    const plan = change(planCodex(EXISTING, ours));
    const edited = plan.text.replace('model = "gpt-5-codex"', 'model = "o5"');
    const undone = undoCodex(edited, plan.record, { existed: true });
    expect(undone).toEqual({
      kind: "restored",
      text: EXISTING.replace('model = "gpt-5-codex"', 'model = "o5"'),
    });
  });

  test("a file prxmpt created is deleted", () => {
    const plan = change(planCodex(null, ours));
    expect(undoCodex(plan.text, plan.record, { existed: false })).toEqual({
      kind: "restored",
      text: null,
    });
  });

  test("a file without prxmpt's markers is left alone", () => {
    expect(undoCodex(EXISTING, {}, { existed: true })).toEqual({
      kind: "restored",
      text: EXISTING,
    });
  });
});
