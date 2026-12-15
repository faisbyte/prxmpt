// Merging prxmpt's OpenTelemetry exporter into Claude Code's user settings
// (~/.claude/settings.json), and taking it out again. Pure: text in, text out.

import { claudeCodeEnv } from "../../src/lib/setup";

type Json = Record<string, unknown>;

/** One key prxmpt set or removed. No `value` means it was removed. */
export type SettingsEdit = {
  path: string[];
  previous?: unknown;
  value?: unknown;
};

export type ClaudePlan =
  | { kind: "invalid"; reason: string }
  | { kind: "conflict"; found: string[] }
  | { kind: "unchanged"; warnings: string[] }
  | { kind: "change"; text: string; edits: SettingsEdit[]; warnings: string[] };

/** Keys that point the exporter somewhere. prxmpt only ever sets the first two. */
const ENDPOINT = "OTEL_EXPORTER_OTLP_ENDPOINT";
const HEADERS = "OTEL_EXPORTER_OTLP_HEADERS";
const PER_SIGNAL = [
  "OTEL_EXPORTER_OTLP_LOGS_ENDPOINT",
  "OTEL_EXPORTER_OTLP_METRICS_ENDPOINT",
  "OTEL_EXPORTER_OTLP_LOGS_HEADERS",
  "OTEL_EXPORTER_OTLP_METRICS_HEADERS",
];
const EXPORTERS = ["OTEL_LOGS_EXPORTER", "OTEL_METRICS_EXPORTER"];
const HELPER = "otelHeadersHelper";

/** Content logging: never set by prxmpt, only warned about. */
const CONTENT_FLAGS: Record<string, string> = {
  OTEL_LOG_USER_PROMPTS: "prompt text",
  OTEL_LOG_ASSISTANT_RESPONSES: "response text",
  OTEL_LOG_TOOL_DETAILS: "tool inputs",
  OTEL_LOG_TOOL_CONTENT: "tool output",
  OTEL_LOG_RAW_API_BODIES: "raw API bodies",
};

/** A setting's value as shown to the user. */
const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The file's indentation, so a rewrite keeps its look. */
const indentOf = (text: string) => /\n([ \t]+)"/.exec(text)?.[1] ?? "  ";

function parse(text: string | null): Json | string {
  if (text === null || text.trim() === "") return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return "it isn't valid JSON";
  }
  if (!isObject(value)) return "it isn't a JSON object";
  if (value.env !== undefined && !isObject(value.env))
    return "its env setting isn't an object";
  return value;
}

/** Lines describing an exporter setup prxmpt didn't write. Header values stay hidden. */
function foreignSetup(settings: Json, env: Json, ours: Json): string[] {
  const found: string[] = [];
  const isOurs = env[ENDPOINT] === ours[ENDPOINT];
  if (env[ENDPOINT] !== undefined && !isOurs)
    found.push(`${ENDPOINT} is ${show(env[ENDPOINT])}`);
  if (env[HEADERS] !== undefined && !isOurs) found.push(`${HEADERS} is set`);
  for (const key of PER_SIGNAL) {
    if (env[key] === undefined) continue;
    found.push(
      key.endsWith("HEADERS") ? `${key} is set` : `${key} is ${show(env[key])}`,
    );
  }
  for (const key of EXPORTERS) {
    const v = env[key];
    if (v !== undefined && v !== "otlp" && v !== "none")
      found.push(`${key} is ${show(v)}`);
  }
  if (settings[HELPER] !== undefined)
    found.push(`${HELPER} is ${show(settings[HELPER])}`);
  return found;
}

function warningsFor(env: Json): string[] {
  return Object.entries(CONTENT_FLAGS)
    .filter(([key]) => {
      const v = env[key];
      return typeof v === "string" && ["1", "true"].includes(v.toLowerCase());
    })
    .map(
      ([key, what]) =>
        `${key} is on, so Claude Code sends ${what}. prxmpt drops it on arrival, but it still leaves your machine.`,
    );
}

/**
 * What connecting would do to the settings file. An exporter pointed anywhere
 * else is a conflict unless `replace` is set; then it's replaced, and every
 * replaced key is recorded so disconnect can put it back.
 */
export function planClaude(
  text: string | null,
  target: { origin: string; token: string },
  { replace = false }: { replace?: boolean } = {},
): ClaudePlan {
  const settings = parse(text);
  if (typeof settings === "string")
    return { kind: "invalid", reason: settings };

  const ours: Json = claudeCodeEnv(target);
  const env: Json = isObject(settings.env) ? settings.env : {};
  const found = foreignSetup(settings, env, ours);
  if (found.length > 0 && !replace) return { kind: "conflict", found };

  const edits: SettingsEdit[] = [];
  const next: Json = { ...settings, env: { ...env } };
  const nextEnv = next.env as Json;
  if (settings.env === undefined) edits.push({ path: ["env"], value: {} });

  if (replace) {
    for (const key of PER_SIGNAL) {
      if (env[key] === undefined) continue;
      edits.push({ path: ["env", key], previous: env[key] });
      delete nextEnv[key];
    }
    if (settings[HELPER] !== undefined) {
      edits.push({ path: [HELPER], previous: settings[HELPER] });
      delete next[HELPER];
    }
  }
  for (const [key, value] of Object.entries(ours)) {
    if (env[key] === value) continue;
    edits.push(
      env[key] === undefined
        ? { path: ["env", key], value }
        : { path: ["env", key], previous: env[key], value },
    );
    nextEnv[key] = value;
  }

  const warnings = warningsFor(env);
  if (edits.length === 0) return { kind: "unchanged", warnings };
  return {
    kind: "change",
    text: `${JSON.stringify(next, null, indentOf(text ?? ""))}\n`,
    edits,
    warnings,
  };
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Takes prxmpt's edits back out. A key is restored only while it still holds
 * the value prxmpt wrote: anything changed since is the user's and stays.
 */
export function undoClaude(
  text: string | null,
  edits: SettingsEdit[],
  { existed }: { existed: boolean },
):
  | { kind: "restored"; text: string | null }
  | { kind: "invalid"; reason: string } {
  if (text === null) return { kind: "restored", text: null };
  const settings = parse(text);
  if (typeof settings === "string")
    return { kind: "invalid", reason: settings };

  const next: Json = { ...settings };
  if (isObject(next.env)) next.env = { ...next.env };
  for (const edit of [...edits].reverse()) {
    const parent = edit.path.length === 2 ? next.env : next;
    if (!isObject(parent)) continue;
    const key = edit.path.at(-1)!;
    if (isObject(edit.value)) {
      // prxmpt created this block; drop it once nothing else is in it.
      if (isObject(parent[key]) && Object.keys(parent[key]).length === 0)
        delete parent[key];
      continue;
    }
    if (!same(parent[key], edit.value)) continue;
    if (edit.previous === undefined) delete parent[key];
    else parent[key] = edit.previous;
  }

  if (!existed && Object.keys(next).length === 0)
    return { kind: "restored", text: null };
  return {
    kind: "restored",
    text: `${JSON.stringify(next, null, indentOf(text))}\n`,
  };
}
