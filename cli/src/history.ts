// Reads Claude Code and Codex session files on this machine and turns them
// into the same daily counts the OTel exporter would have produced.
//
// Privacy: a line's text is read only to measure a prompt's length. Nothing
// but counts, model names and dates leaves this module.

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

import type { BackfillDay } from "../../src/lib/cli-api";
import type { BackfillSource } from "../../src/lib/cli-constants";
import { addDays, localDateOf } from "../../src/lib/dates";
import { MODEL_NAME } from "../../src/lib/model-name";
import {
  INGEST_MAX_AGE_DAYS,
  SUBSTANTIVE_PROMPT_MIN_LENGTH,
} from "../../src/server/scoring/config";

/** A gap longer than this between two events in a session counts as idle. */
export const IDLE_CAP_MS = 5 * 60_000;

type Activity =
  | { kind: "prompt"; length: number }
  | { kind: "tool"; count: number }
  | { kind: "request"; model?: string; tokensIn: number; tokensOut: number }
  | { kind: "tick" };

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;

/** Days are built up here, one entry per local date. */
class Days {
  private days = new Map<string, BackfillDay>();
  private sessions = new Map<string, { first: number; last: number }>();

  constructor(
    private timezone: string,
    private from: string,
    private to: string,
  ) {}

  private day(at: Date) {
    const date = localDateOf(at, this.timezone);
    if (date < this.from || date > this.to) return null;
    let day = this.days.get(date);
    if (!day) {
      day = {
        date,
        prompts_substantive: 0,
        prompts_short: 0,
        agent_sessions: 0,
        agent_active_min: 0,
        tool_calls: 0,
        tokens_in: 0,
        tokens_out: 0,
        models: {},
      };
      this.days.set(date, day);
    }
    return day;
  }

  add(at: Date, session: string, activity: Activity) {
    const t = at.getTime();
    const seen = this.sessions.get(session);
    const gap = seen ? t - seen.last : 0;
    this.sessions.set(session, {
      first: Math.min(seen?.first ?? t, t),
      last: Math.max(seen?.last ?? t, t),
    });

    const day = this.day(at);
    if (!day) return;
    if (gap > 0) day.agent_active_min += Math.min(gap, IDLE_CAP_MS) / 60_000;
    switch (activity.kind) {
      case "prompt":
        if (activity.length >= SUBSTANTIVE_PROMPT_MIN_LENGTH)
          day.prompts_substantive++;
        else day.prompts_short++;
        break;
      case "tool":
        day.tool_calls += activity.count;
        break;
      case "request":
        day.tokens_in += activity.tokensIn;
        day.tokens_out += activity.tokensOut;
        if (activity.model)
          day.models[activity.model] = (day.models[activity.model] ?? 0) + 1;
        break;
    }
  }

  result(): BackfillDay[] {
    for (const { first } of this.sessions.values()) {
      const day = this.day(new Date(first));
      if (day) day.agent_sessions++;
    }
    return [...this.days.values()]
      .map((d) => ({
        ...d,
        agent_active_min: Math.round(d.agent_active_min * 100) / 100,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
}

const modelName = (v: unknown) =>
  typeof v === "string" && MODEL_NAME.test(v) && v !== "<synthetic>"
    ? v
    : undefined;

const textLength = (content: unknown): number | null => {
  if (typeof content === "string") return content.length;
  if (!Array.isArray(content)) return null;
  let length = 0;
  for (const block of content) {
    if (!isObject(block)) continue;
    if (block.type === "tool_result") return null;
    if (block.type === "text" && typeof block.text === "string")
      length += block.text.length;
  }
  return length;
};

/** Text Claude Code writes as a user message that the user didn't type. */
const SYNTHETIC = /^(<local-command-|\[Request interrupted by user)/;

/** Claude Code lines that show the session was active, with nothing to count. */
const ACTIVE_LINES = new Set(["system", "attachment", "assistant"]);

/** Reads Claude Code transcript lines (~/.claude/projects/**\/*.jsonl). */
function claudeReader() {
  const seen = new Set<string>();
  const responses = new Map<string, { tokensIn: number; tokensOut: number }>();

  return (
    line: Json,
    emit: (at: Date, session: string, a: Activity) => void,
  ) => {
    const at = new Date(String(line.timestamp));
    const session = line.sessionId;
    if (Number.isNaN(at.getTime()) || typeof session !== "string") return;
    if (typeof line.uuid === "string") {
      if (seen.has(line.uuid)) return;
      seen.add(line.uuid);
    }
    const message = isObject(line.message) ? line.message : {};

    if (line.type === "user") {
      const content = message.content;
      const results = Array.isArray(content)
        ? content.filter((b) => isObject(b) && b.type === "tool_result").length
        : 0;
      if (results > 0)
        return emit(at, session, { kind: "tool", count: results });

      const length = textLength(content);
      const typed =
        length !== null &&
        line.isMeta !== true &&
        line.isSidechain !== true &&
        line.isCompactSummary !== true &&
        !(typeof content === "string" && SYNTHETIC.test(content));
      return emit(
        at,
        session,
        typed ? { kind: "prompt", length } : { kind: "tick" },
      );
    }

    if (line.type === "assistant" && typeof message.id === "string") {
      // One response can span several lines; count it once, with its final usage.
      const usage = isObject(message.usage) ? message.usage : {};
      const before = responses.get(message.id);
      const tokensIn = Math.max(num(usage.input_tokens), before?.tokensIn ?? 0);
      const tokensOut = Math.max(
        num(usage.output_tokens),
        before?.tokensOut ?? 0,
      );
      responses.set(message.id, { tokensIn, tokensOut });
      return emit(at, session, {
        kind: "request",
        model: before ? undefined : modelName(message.model),
        tokensIn: tokensIn - (before?.tokensIn ?? 0),
        tokensOut: tokensOut - (before?.tokensOut ?? 0),
      });
    }

    if (ACTIVE_LINES.has(String(line.type))) {
      emit(at, session, { kind: "tick" });
    }
  };
}

const TOOL_CALLS = new Set([
  "function_call",
  "custom_tool_call",
  "local_shell_call",
]);

/** Reads Codex rollout lines (~/.codex/sessions/**\/rollout-*.jsonl). */
function codexReader() {
  const seen = new Set<string>();
  let current = "";
  let session = "";
  let model: string | undefined;

  return (
    line: Json,
    emit: (at: Date, session: string, a: Activity) => void,
    raw: string,
    file: string,
  ) => {
    if (file !== current) [current, session, model] = [file, "", undefined];
    const key = createHash("sha1").update(raw).digest("base64").slice(0, 16);
    if (seen.has(key)) return;
    seen.add(key);

    const payload = isObject(line.payload) ? line.payload : {};
    if (line.type === "session_meta") {
      session = typeof payload.id === "string" ? payload.id : file;
      model = undefined;
    }
    if (line.type === "turn_context") model = modelName(payload.model) ?? model;
    const at = new Date(String(line.timestamp));
    if (Number.isNaN(at.getTime())) return;
    const id = session || file;

    if (line.type === "event_msg" && payload.type === "user_message") {
      const typed = payload.kind === undefined || payload.kind === "plain";
      const length =
        typeof payload.message === "string" ? payload.message.length : 0;
      return emit(
        at,
        id,
        typed ? { kind: "prompt", length } : { kind: "tick" },
      );
    }
    if (line.type === "response_item" && TOOL_CALLS.has(String(payload.type))) {
      return emit(at, id, { kind: "tool", count: 1 });
    }
    if (
      line.type === "event_msg" &&
      payload.type === "token_count" &&
      isObject(payload.info)
    ) {
      const usage = isObject(payload.info.last_token_usage)
        ? payload.info.last_token_usage
        : {};
      return emit(at, id, {
        kind: "request",
        model,
        tokensIn: Math.max(
          0,
          num(usage.input_tokens) - num(usage.cached_input_tokens),
        ),
        tokensOut: num(usage.output_tokens),
      });
    }
    emit(at, id, { kind: "tick" });
  };
}

async function* jsonlFiles(dir: string): AsyncGenerator<string> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* jsonlFiles(path);
    else if (entry.isFile() && entry.name.endsWith(".jsonl")) yield path;
  }
}

/** Where each tool keeps its history, under its config folder. */
const FOLDERS: Record<BackfillSource, string[]> = {
  claude_code: ["projects"],
  codex: ["sessions", "archived_sessions"],
};

export type History = {
  days: BackfillDay[];
  files: number;
  skippedLines: number;
};

/**
 * Daily counts from one tool's local history, bucketed by the profile's time
 * zone and limited to the 365 days ending `today`. Files are streamed line by
 * line, so a history of any size fits in memory.
 */
export async function readHistory(
  source: BackfillSource,
  root: string,
  { timezone, today }: { timezone: string; today: string },
): Promise<History> {
  const days = new Days(
    timezone,
    addDays(today, -(INGEST_MAX_AGE_DAYS - 1)),
    today,
  );
  const read = source === "claude_code" ? claudeReader() : codexReader();
  let files = 0;
  let skippedLines = 0;

  for (const folder of FOLDERS[source]) {
    for await (const file of jsonlFiles(join(root, folder))) {
      files++;
      const lines = createInterface({
        input: createReadStream(file, { encoding: "utf8" }),
        crlfDelay: Infinity,
      });
      for await (const raw of lines) {
        if (raw.trim() === "") continue;
        let line: unknown;
        try {
          line = JSON.parse(raw);
        } catch {
          skippedLines++;
          continue;
        }
        if (!isObject(line)) continue;
        read(
          line,
          (at, session, activity) => days.add(at, session, activity),
          raw,
          file,
        );
      }
    }
  }
  return { days: days.result(), files, skippedLines };
}
