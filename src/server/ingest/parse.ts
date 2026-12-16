// Turns OTLP/JSON log and metric exports into activity events.
//
// Privacy: this file reads a fixed allowlist of attributes (event name and
// kind, timestamp, sequence, session, conversation and call ids, prompt_length,
// token counts, model name and metric values). Nothing else in the payload,
// such as prompt, prompt_text, response, tool_input, tool_parameters, error or
// user.email, or Codex's arguments and output, is copied into an event, so it
// can never reach the database. Ids are only ever stored hashed.

import { createHash } from "node:crypto";

import { MODEL_NAME } from "~/lib/model-name";
import {
  INGEST_MAX_AGE_DAYS,
  INGEST_MAX_FUTURE_HOURS,
  SUBSTANTIVE_PROMPT_MIN_LENGTH,
  type CountField,
} from "~/server/scoring/config";

export type SourceKind = "claude_code" | "codex";

export type ActivityEvent = {
  /** SHA-256 of the event's identity, used to drop replays. */
  key: string;
  source: SourceKind;
  at: Date;
  counts: Partial<Record<CountField, number>>;
  model?: string;
  /**
   * Hash of the session the event belongs to, for tools that don't report
   * sessions and active time themselves. See session-time.ts.
   */
  session?: string;
};

/**
 * `ignored`: records that carry no signal we score (other events, unknown
 * services). `rejected`: records with invalid numbers or timestamps outside
 * the accepted window; these are reported back as OTLP partial success.
 */
export type ParseResult = {
  events: ActivityEvent[];
  ignored: number;
  rejected: number;
};

/** Exporter service.name → source. Gemini CLI is a next step. */
const SERVICE_SOURCES: Record<string, SourceKind> = {
  "claude-code": "claude_code",
  "claude-code-desktop": "claude_code",
};

const AGGREGATION_TEMPORALITY_DELTA = 1;

type Attributes = Map<string, string | number | boolean>;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function anyValue(v: unknown): string | number | boolean | undefined {
  if (!isObject(v)) return undefined;
  if (typeof v.stringValue === "string") return v.stringValue;
  if (typeof v.boolValue === "boolean") return v.boolValue;
  if (typeof v.doubleValue === "number") return v.doubleValue;
  // int64 arrives as a string in OTLP/JSON, sometimes as a number.
  if (typeof v.intValue === "string" || typeof v.intValue === "number") {
    const n = Number(v.intValue);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function readAttributes(list: unknown): Attributes {
  const out: Attributes = new Map();
  for (const item of asArray(list)) {
    if (!isObject(item) || typeof item.key !== "string") continue;
    const value = anyValue(item.value);
    if (value !== undefined) out.set(item.key, value);
  }
  return out;
}

const str = (a: Attributes, key: string) => {
  const v = a.get(key);
  return typeof v === "string" ? v : undefined;
};

const INVALID = Symbol("invalid");

/** A finite number ≥ 0 (and an integer, unless `fractional`), or INVALID. */
function nonNegative(v: unknown, fractional = false): number | typeof INVALID {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return INVALID;
  if (!fractional && !Number.isSafeInteger(n)) return INVALID;
  return n;
}

/** Like nonNegative, but a missing attribute counts as `fallback`. */
const count = (a: Attributes, key: string, fallback = 0) =>
  a.has(key) ? nonNegative(a.get(key)) : fallback;

const validDate = (d: Date) => (Number.isNaN(d.getTime()) ? undefined : d);

function fromNanos(v: unknown): Date | undefined {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  try {
    const ms = Number(BigInt(v) / 1_000_000n);
    return ms > 0 ? validDate(new Date(ms)) : undefined;
  } catch {
    return undefined;
  }
}

const fromIso = (v: string | undefined) =>
  v ? validDate(new Date(v)) : undefined;

const DAY_MS = 86_400_000;

function inWindow(at: Date, now: Date): boolean {
  const t = at.getTime();
  return (
    t <= now.getTime() + INGEST_MAX_FUTURE_HOURS * 3_600_000 &&
    t >= now.getTime() - INGEST_MAX_AGE_DAYS * DAY_MS
  );
}

const hash = (parts: unknown[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");

/**
 * Codex exports under the name of whatever started it (codex_cli_rs,
 * codex-app-server, an SDK client's own name), so its instrumentation scope,
 * which is always codex_otel, identifies it instead.
 */
const CODEX_SCOPE = /^codex_otel\b/;

function sourceOf(resource: unknown, scope?: unknown): SourceKind | undefined {
  const name = str(
    readAttributes(isObject(resource) ? resource.attributes : undefined),
    "service.name",
  );
  if (name && Object.hasOwn(SERVICE_SOURCES, name))
    return SERVICE_SOURCES[name];
  return isObject(scope) &&
    typeof scope.name === "string" &&
    CODEX_SCOPE.test(scope.name)
    ? "codex"
    : undefined;
}

type Signal = Pick<ActivityEvent, "counts" | "model">;

const modelName = (v: string | undefined) =>
  v && MODEL_NAME.test(v) ? v : undefined;

function promptCounts(a: Attributes): Signal | typeof INVALID {
  const length = count(a, "prompt_length");
  if (length === INVALID) return INVALID;
  return length >= SUBSTANTIVE_PROMPT_MIN_LENGTH
    ? { counts: { prompts_substantive: 1 } }
    : { counts: { prompts_short: 1 } };
}

/**
 * How to read one tool's log events. `counts` is what an event adds: undefined
 * if it adds nothing, INVALID if it's malformed. `identity` is what makes an
 * event unique within its timestamp and name, or INVALID without it.
 */
type LogReader = {
  prefix: RegExp;
  counts: (name: string, a: Attributes) => Signal | undefined | typeof INVALID;
  identity: (a: Attributes) => unknown[] | typeof INVALID;
  session?: (a: Attributes) => string | undefined;
};

const LOG_READERS: Record<SourceKind, LogReader> = {
  claude_code: {
    prefix: /^(claude_code\.)?/,
    counts(name, a) {
      switch (name) {
        case "user_prompt":
          return promptCounts(a);
        case "tool_result":
          return { counts: { tool_calls: 1 } };
        case "api_request": {
          const tokensIn = count(a, "input_tokens");
          const tokensOut = count(a, "output_tokens");
          if (tokensIn === INVALID || tokensOut === INVALID) return INVALID;
          return {
            counts: { tokensIn, tokensOut },
            model: modelName(str(a, "model")),
          };
        }
      }
    },
    identity: (a) => [
      str(a, "session.id") ?? null,
      a.get("event.sequence") ?? null,
    ],
  },

  codex: {
    prefix: /^codex\./,
    counts(name, a) {
      switch (name) {
        case "user_prompt":
          return promptCounts(a);
        case "tool_result":
          return { counts: { tool_calls: 1 } };
        case "sse_event": {
          // Codex logs response.completed twice per response: once as a plain
          // stream event and once with the token counts. Only that one counts.
          if (
            str(a, "event.kind") !== "response.completed" ||
            !a.has("input_token_count")
          )
            return undefined;
          const input = count(a, "input_token_count");
          const cached = count(a, "cached_token_count");
          const tokensOut = count(a, "output_token_count");
          if (input === INVALID || cached === INVALID || tokensOut === INVALID)
            return INVALID;
          // Its input includes cached tokens, which Claude Code's leaves out.
          return {
            counts: { tokensIn: Math.max(0, input - cached), tokensOut },
            model: modelName(str(a, "model")),
          };
        }
      }
    },
    identity(a) {
      const conversation = str(a, "conversation.id");
      return conversation ? [conversation, str(a, "call_id") ?? null] : INVALID;
    },
    session: (a) => str(a, "conversation.id"),
  },
};

export function parseLogs(payload: unknown, now = new Date()): ParseResult {
  const result: ParseResult = { events: [], ignored: 0, rejected: 0 };
  if (!isObject(payload)) return result;

  for (const resourceLogs of asArray(payload.resourceLogs)) {
    if (!isObject(resourceLogs)) continue;

    for (const scopeLogs of asArray(resourceLogs.scopeLogs)) {
      if (!isObject(scopeLogs)) continue;
      const source = sourceOf(resourceLogs.resource, scopeLogs.scope);
      const reader = source && LOG_READERS[source];

      for (const record of asArray(scopeLogs.logRecords)) {
        if (!isObject(record)) continue;
        const a = readAttributes(record.attributes);
        const eventName = str(a, "event.name") ?? "";
        const name = eventName.replace(reader?.prefix ?? "", "");
        const signal = reader?.prefix.test(eventName) && reader.counts(name, a);
        if (!source || !reader || !signal) {
          result.ignored++;
          continue;
        }
        const at =
          fromIso(str(a, "event.timestamp")) ??
          fromNanos(record.timeUnixNano) ??
          fromNanos(record.observedTimeUnixNano);
        const identity = reader.identity(a);
        if (
          signal === INVALID ||
          identity === INVALID ||
          !at ||
          !inWindow(at, now)
        ) {
          result.rejected++;
          continue;
        }
        const key = hash([
          "log",
          ...identity,
          str(a, "event.timestamp") ?? String(record.timeUnixNano),
          name,
        ]);
        const session = reader.session?.(a);
        result.events.push({
          key,
          source,
          at,
          ...signal,
          ...(session && { session: hash(["session", source, session]) }),
        });
      }
    }
  }
  return result;
}

const METRIC_SIGNALS: Record<
  string,
  { fractional: boolean; toCounts: (value: number) => ActivityEvent["counts"] }
> = {
  "claude_code.session.count": {
    fractional: false,
    toCounts: (v) => ({ agent_sessions: v }),
  },
  "claude_code.active_time.total": {
    fractional: true,
    toCounts: (seconds) => ({ agent_active_min: seconds / 60 }),
  },
};

function isDelta(temporality: unknown): boolean {
  return (
    temporality === AGGREGATION_TEMPORALITY_DELTA ||
    temporality === "AGGREGATION_TEMPORALITY_DELTA"
  );
}

export function parseMetrics(payload: unknown, now = new Date()): ParseResult {
  const result: ParseResult = { events: [], ignored: 0, rejected: 0 };
  if (!isObject(payload)) return result;

  for (const resourceMetrics of asArray(payload.resourceMetrics)) {
    if (!isObject(resourceMetrics)) continue;
    const source = sourceOf(resourceMetrics.resource);

    for (const scopeMetrics of asArray(resourceMetrics.scopeMetrics)) {
      if (!isObject(scopeMetrics)) continue;

      for (const metric of asArray(scopeMetrics.metrics)) {
        if (!isObject(metric) || typeof metric.name !== "string") continue;
        const signal = METRIC_SIGNALS[metric.name];
        const sum = isObject(metric.sum) ? metric.sum : undefined;
        const points = asArray(sum?.dataPoints);

        if (
          !source ||
          !signal ||
          !sum ||
          !isDelta(sum.aggregationTemporality)
        ) {
          result.ignored += Math.max(points.length, 1);
          continue;
        }

        for (const point of points) {
          if (!isObject(point)) continue;
          const value = nonNegative(
            point.asInt ?? point.asDouble,
            signal.fractional,
          );
          if (value === 0) {
            result.ignored++;
            continue;
          }
          const at = fromNanos(point.timeUnixNano);
          if (value === INVALID || !at || !inWindow(at, now)) {
            result.rejected++;
            continue;
          }
          const attributes = [...readAttributes(point.attributes)].sort(
            ([x], [y]) => x.localeCompare(y),
          );
          const key = hash([
            "metric",
            metric.name,
            attributes,
            String(point.startTimeUnixNano),
            String(point.timeUnixNano),
          ]);
          result.events.push({
            key,
            source,
            at,
            counts: signal.toCounts(value),
          });
        }
      }
    }
  }
  return result;
}
