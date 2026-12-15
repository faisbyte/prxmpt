// Copy-paste setup for connecting Claude Code. Prompt and tool-detail logging
// stay off: the server drops that content anyway, so there is no reason to send it.

import { DEFAULT_SERVER, NPX_COMMAND } from "./cli-constants";

type Options = { origin: string; token: string };

const base = (origin: string) => origin.replace(/\/+$/, "");

export function claudeCodeEnv({
  origin,
  token,
}: Options): Record<string, string> {
  return {
    CLAUDE_CODE_ENABLE_TELEMETRY: "1",
    OTEL_LOGS_EXPORTER: "otlp",
    OTEL_METRICS_EXPORTER: "otlp",
    // Claude Code defaults to http/protobuf; this receiver reads JSON.
    OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
    // The exporter appends /v1/logs and /v1/metrics.
    OTEL_EXPORTER_OTLP_ENDPOINT: `${base(origin)}/api/otlp`,
    OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer ${token}`,
    OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: "delta",
  };
}

export function shellExports(options: Options): string {
  return Object.entries(claudeCodeEnv(options))
    .map(([key, value]) => `export ${key}="${value}"`)
    .join("\n");
}

/** For ~/.claude/settings.json. Project settings files can't set OTEL_* exporters. */
export function settingsJson(options: Options): string {
  return JSON.stringify({ env: claudeCodeEnv(options) }, null, 2);
}

/** README snippet: GitHub swaps in the dark badge for readers on its dark theme. */
export function badgeMarkdown({
  origin,
  handle,
}: {
  origin: string;
  handle: string;
}): string {
  const site = base(origin);
  const badge = `${site}/badge/${handle}.svg`;
  return [
    `<a href="${site}/${handle}">`,
    `  <picture>`,
    `    <source media="(prefers-color-scheme: dark)" srcset="${badge}?theme=dark">`,
    `    <img alt="prxmpt activity for @${handle} (self-reported)" src="${badge}">`,
    `  </picture>`,
    `</a>`,
  ].join("\n");
}

/** The one command that sets everything up, naming this server unless it's the default. */
export function cliCommand(origin: string): string {
  const site = base(origin);
  return site === DEFAULT_SERVER
    ? NPX_COMMAND
    : `${NPX_COMMAND} --server ${site}`;
}
