import { describe, expect, test } from "vitest";

import { planClaude, undoClaude, type ClaudePlan } from "./claude-settings";

const ORIGIN = "https://prxmpt.example";
const TOKEN = "prxmpt_secret123";
const ours = { origin: ORIGIN, token: TOKEN };

const OUR_ENV = {
  CLAUDE_CODE_ENABLE_TELEMETRY: "1",
  OTEL_LOGS_EXPORTER: "otlp",
  OTEL_METRICS_EXPORTER: "otlp",
  OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
  OTEL_EXPORTER_OTLP_ENDPOINT: `${ORIGIN}/api/otlp`,
  OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer ${TOKEN}`,
  OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: "delta",
};

const json = (o: unknown, indent = 2) => `${JSON.stringify(o, null, indent)}\n`;

function change(plan: ClaudePlan) {
  if (plan.kind !== "change")
    throw new Error(`expected a change, got ${plan.kind}`);
  return plan;
}

describe("planClaude", () => {
  test("a missing file gets an env block with the prxmpt exporter", () => {
    const plan = change(planClaude(null, ours));
    expect(JSON.parse(plan.text)).toEqual({ env: OUR_ENV });
    expect(plan.text.endsWith("\n")).toBe(true);
  });

  test("an empty file is treated as no settings", () => {
    expect(JSON.parse(change(planClaude("  \n", ours)).text)).toEqual({
      env: OUR_ENV,
    });
  });

  test("existing settings and env vars are kept, in their order", () => {
    const before = {
      model: "opus",
      permissions: { allow: ["Bash(pnpm test)"] },
      env: { DISABLE_AUTOUPDATER: "1" },
      hooks: {},
    };
    const after = JSON.parse(change(planClaude(json(before), ours)).text) as {
      env: Record<string, string>;
    };
    expect(Object.keys(after)).toEqual([
      "model",
      "permissions",
      "env",
      "hooks",
    ]);
    expect(after).toMatchObject({
      ...before,
      env: { DISABLE_AUTOUPDATER: "1", ...OUR_ENV },
    });
    expect(Object.keys(after.env)[0]).toBe("DISABLE_AUTOUPDATER");
  });

  test("the file's indentation is kept", () => {
    const plan = change(planClaude(json({ model: "opus" }, 4), ours));
    expect(plan.text).toContain('\n    "model": "opus"');
  });

  test("every edit records what was there before", () => {
    const plan = change(
      planClaude(
        json({
          env: {
            CLAUDE_CODE_ENABLE_TELEMETRY: "1",
            OTEL_EXPORTER_OTLP_PROTOCOL: "grpc",
          },
        }),
        ours,
      ),
    );
    const byKey = Object.fromEntries(
      plan.edits.map((e) => [e.path.join("."), e]),
    );
    expect(byKey["env.CLAUDE_CODE_ENABLE_TELEMETRY"]).toBeUndefined();
    expect(byKey["env.OTEL_EXPORTER_OTLP_PROTOCOL"]).toEqual({
      path: ["env", "OTEL_EXPORTER_OTLP_PROTOCOL"],
      previous: "grpc",
      value: "http/json",
    });
    expect(byKey["env.OTEL_LOGS_EXPORTER"]).toEqual({
      path: ["env", "OTEL_LOGS_EXPORTER"],
      value: "otlp",
    });
  });

  test("running it again changes nothing", () => {
    const first = change(planClaude(json({ model: "opus" }), ours));
    expect(planClaude(first.text, ours)).toEqual({
      kind: "unchanged",
      warnings: [],
    });
  });

  test("a new token replaces only the header", () => {
    const first = change(planClaude(null, ours));
    const plan = change(
      planClaude(first.text, { origin: ORIGIN, token: "prxmpt_new" }),
    );
    expect(plan.edits).toEqual([
      {
        path: ["env", "OTEL_EXPORTER_OTLP_HEADERS"],
        previous: `Authorization=Bearer ${TOKEN}`,
        value: "Authorization=Bearer prxmpt_new",
      },
    ]);
  });

  test.each([
    [
      "another collector's endpoint",
      {
        env: { OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.corp.example:4318" },
      },
      "OTEL_EXPORTER_OTLP_ENDPOINT is https://otel.corp.example:4318",
    ],
    [
      "a per-signal endpoint",
      {
        env: {
          OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: "https://logs.corp.example/v1/logs",
        },
      },
      "OTEL_EXPORTER_OTLP_LOGS_ENDPOINT is https://logs.corp.example/v1/logs",
    ],
    [
      "headers for another collector",
      { env: { OTEL_EXPORTER_OTLP_HEADERS: "x-api-key=corp-secret" } },
      "OTEL_EXPORTER_OTLP_HEADERS is set",
    ],
    [
      "a headers helper",
      { otelHeadersHelper: "/opt/corp/otel-headers.sh" },
      "otelHeadersHelper is /opt/corp/otel-headers.sh",
    ],
    [
      "a Prometheus metrics exporter",
      { env: { OTEL_METRICS_EXPORTER: "prometheus" } },
      "OTEL_METRICS_EXPORTER is prometheus",
    ],
  ])("%s is a conflict, and is left alone", (_, settings, line) => {
    const plan = planClaude(json(settings), ours);
    expect(plan.kind).toBe("conflict");
    if (plan.kind !== "conflict") return;
    expect(plan.found).toContain(line);
    expect(JSON.stringify(plan)).not.toContain("corp-secret");
  });

  test("exporters switched off are not a conflict", () => {
    const plan = change(
      planClaude(json({ env: { OTEL_LOGS_EXPORTER: "none" } }), ours),
    );
    expect(JSON.parse(plan.text)).toEqual({ env: OUR_ENV });
  });

  test("with replace, a conflicting setup is replaced and every removed key recorded", () => {
    const before = {
      otelHeadersHelper: "/opt/corp/otel-headers.sh",
      env: {
        OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.corp.example:4318",
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: "https://logs.corp.example/v1/logs",
      },
    };
    const plan = change(planClaude(json(before), ours, { replace: true }));
    expect(JSON.parse(plan.text)).toEqual({ env: OUR_ENV });
    expect(plan.edits).toContainEqual({
      path: ["otelHeadersHelper"],
      previous: "/opt/corp/otel-headers.sh",
    });
    expect(plan.edits).toContainEqual({
      path: ["env", "OTEL_EXPORTER_OTLP_LOGS_ENDPOINT"],
      previous: "https://logs.corp.example/v1/logs",
    });
  });

  test("prompt and tool content logging are never switched on", () => {
    const plan = change(planClaude(null, ours));
    expect(plan.text).not.toMatch(/OTEL_LOG_/);
  });

  test("content logging that is already on is left as is, with a warning", () => {
    const plan = change(
      planClaude(json({ env: { OTEL_LOG_USER_PROMPTS: "1" } }), ours),
    );
    expect(JSON.parse(plan.text)).toMatchObject({
      env: { OTEL_LOG_USER_PROMPTS: "1" },
    });
    expect(plan.warnings).toEqual([
      "OTEL_LOG_USER_PROMPTS is on, so Claude Code sends prompt text. prxmpt drops it on arrival, but it still leaves your machine.",
    ]);
  });

  test.each([
    ["broken JSON", '{"model": "opus",'],
    ["a top-level array", "[]"],
    ["an env that isn't an object", '{"env": "OTEL=1"}'],
  ])("%s is reported as invalid and not touched", (_, text) => {
    expect(planClaude(text, ours).kind).toBe("invalid");
  });
});

describe("undoClaude", () => {
  test("removes what was added and puts back what was replaced", () => {
    const before = {
      model: "opus",
      env: { DISABLE_AUTOUPDATER: "1", OTEL_EXPORTER_OTLP_PROTOCOL: "grpc" },
    };
    const plan = change(planClaude(json(before), ours));
    const undone = undoClaude(plan.text, plan.edits, { existed: true });
    expect(undone.kind).toBe("restored");
    if (undone.kind !== "restored") return;
    expect(JSON.parse(undone.text!)).toEqual(before);
  });

  test("restores a replaced conflicting setup", () => {
    const before = {
      otelHeadersHelper: "/opt/corp/otel-headers.sh",
      env: { OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.corp.example:4318" },
    };
    const plan = change(planClaude(json(before), ours, { replace: true }));
    const undone = undoClaude(plan.text, plan.edits, { existed: true });
    if (undone.kind !== "restored") throw new Error("not restored");
    expect(JSON.parse(undone.text!)).toEqual(before);
  });

  test("leaves a key alone if it was changed after connecting", () => {
    const plan = change(planClaude(null, ours));
    const edited = JSON.parse(plan.text) as { env: Record<string, string> };
    edited.env.OTEL_METRICS_EXPORTER = "otlp,console";
    edited.env.MY_VAR = "x";
    const undone = undoClaude(json(edited), plan.edits, { existed: false });
    if (undone.kind !== "restored") throw new Error("not restored");
    expect(JSON.parse(undone.text!)).toEqual({
      env: { OTEL_METRICS_EXPORTER: "otlp,console", MY_VAR: "x" },
    });
  });

  test("a file that prxmpt created and nothing else uses is deleted", () => {
    const plan = change(planClaude(null, ours));
    expect(undoClaude(plan.text, plan.edits, { existed: false })).toEqual({
      kind: "restored",
      text: null,
    });
  });

  test("an env block that prxmpt created is removed when empty", () => {
    const plan = change(planClaude(json({ model: "opus" }), ours));
    const undone = undoClaude(plan.text, plan.edits, { existed: true });
    if (undone.kind !== "restored") throw new Error("not restored");
    expect(JSON.parse(undone.text!)).toEqual({ model: "opus" });
  });

  test("a file that became invalid is reported, not touched", () => {
    const plan = change(planClaude(null, ours));
    expect(undoClaude("{oops", plan.edits, { existed: true }).kind).toBe(
      "invalid",
    );
  });

  test("a file that was deleted since stays deleted", () => {
    const plan = change(planClaude(null, ours));
    expect(undoClaude(null, plan.edits, { existed: true })).toEqual({
      kind: "restored",
      text: null,
    });
  });
});
