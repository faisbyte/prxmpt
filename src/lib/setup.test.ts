import { describe, expect, test } from "vitest";

import { DEFAULT_SERVER } from "./cli-constants";
import {
  badgeMarkdown,
  claudeCodeEnv,
  cliCommand,
  shellExports,
  settingsJson,
} from "./setup";

const opts = { origin: "https://prxmpt.example/", token: "prxmpt_abc" };

describe("claudeCodeEnv", () => {
  const env = claudeCodeEnv(opts);

  test("turns on telemetry with OTLP logs and metrics over http/json", () => {
    expect(env).toMatchObject({
      CLAUDE_CODE_ENABLE_TELEMETRY: "1",
      OTEL_LOGS_EXPORTER: "otlp",
      OTEL_METRICS_EXPORTER: "otlp",
      OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
      OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: "delta",
    });
  });

  test("points at the receiver base path, which the exporter extends with /v1/logs", () => {
    expect(env.OTEL_EXPORTER_OTLP_ENDPOINT).toBe(
      "https://prxmpt.example/api/otlp",
    );
  });

  test("sends the token as a bearer header", () => {
    expect(env.OTEL_EXPORTER_OTLP_HEADERS).toBe(
      "Authorization=Bearer prxmpt_abc",
    );
  });

  test("never turns on prompt or tool-detail logging", () => {
    expect(Object.keys(env)).not.toContain("OTEL_LOG_USER_PROMPTS");
    expect(Object.keys(env)).not.toContain("OTEL_LOG_TOOL_DETAILS");
  });
});

test("shellExports quotes every value", () => {
  const shell = shellExports(opts);
  expect(shell).toContain(
    'export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer prxmpt_abc"',
  );
  expect(shell.split("\n")).toHaveLength(7);
});

test("settingsJson is valid JSON with an env block", () => {
  const parsed = JSON.parse(settingsJson(opts)) as {
    env: Record<string, string>;
  };
  expect(parsed.env.OTEL_EXPORTER_OTLP_PROTOCOL).toBe("http/json");
});

test("badgeMarkdown links the badge to the profile, with a dark variant", () => {
  const md = badgeMarkdown({
    origin: "https://prxmpt.example",
    handle: "ada",
  });
  expect(md).toContain('<a href="https://prxmpt.example/ada">');
  expect(md).toContain(
    'srcset="https://prxmpt.example/badge/ada.svg?theme=dark"',
  );
  expect(md).toContain('src="https://prxmpt.example/badge/ada.svg"');
  expect(md).toContain('alt="prxmpt activity for @ada (self-reported)"');
});

describe("cliCommand", () => {
  test("is plain npx @prxmpt/cli on the default server", () => {
    expect(cliCommand(DEFAULT_SERVER)).toBe("npx @prxmpt/cli");
  });

  test("names any other server, without a trailing slash", () => {
    expect(cliCommand("https://prxmpt.example/")).toBe(
      "npx @prxmpt/cli --server https://prxmpt.example",
    );
  });
});
