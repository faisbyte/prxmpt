// Merging prxmpt's log exporter into Codex's ~/.codex/config.toml, and taking
// it out again. The file is edited as text, so comments and layout survive;
// what prxmpt adds sits between marker comments. Pure: text in, text out.

import { parse } from "smol-toml";

export type CodexRecord = {
  /** The original exporter line prxmpt replaced, if any. */
  replaced?: string;
  /** Blank space added before the block, so undo can take it out too. */
  spacer?: string;
};

export type CodexPlan =
  | { kind: "invalid"; reason: string }
  | { kind: "conflict"; found: string[] }
  | { kind: "unchanged"; warnings: string[] }
  | {
      kind: "change";
      text: string;
      record: CodexRecord;
      warnings: string[];
      /** It already sends here with this token; only details would change. */
      connected: boolean;
    };

const START =
  "# prxmpt:start (added by prxmpt connect; prxmpt disconnect removes it)";
const END = "# prxmpt:end";
const START_LINE = /^# prxmpt:start.*$/m;
const END_LINE = /^# prxmpt:end[ \t]*(\r?\n|$)/m;
const OTEL_HEADER = /^[ \t]*\[[ \t]*otel[ \t]*\][ \t]*(#.*)?(\r?\n|$)/m;
const TABLE_HEADER = /^[ \t]*\[/m;
const EXPORTER_LINE = /^[ \t]*exporter[ \t]*=.*$/m;

type Toml = Record<string, unknown>;
const isObject = (v: unknown): v is Toml =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const str = (s: string) => JSON.stringify(s);

export function codexEndpoint(origin: string) {
  return `${origin.replace(/\/+$/, "")}/api/otlp/v1/logs`;
}

/** Codex sends OTLP logs; prxmpt reads them as JSON over HTTP. */
function exporterLine({ origin, token }: { origin: string; token: string }) {
  return `exporter = { otlp-http = { endpoint = ${str(codexEndpoint(origin))}, protocol = "json", headers = { authorization = ${str(`Bearer ${token}`)} } } }`;
}

/**
 * Less for Codex to send: no command output, and no event for every streamed
 * chunk. It has no setting to leave out tool arguments.
 */
const LESS_DETAIL: Record<string, string> = {
  tool_result: "tool_result = { max_bytes = 0 }",
  log_sse_deltas: "log_sse_deltas = false",
};

function block(lines: string[]) {
  return `${[START, ...lines, END].join("\n")}\n`;
}

function describe(exporter: unknown): string {
  if (typeof exporter === "string") return `[otel] exporter is ${exporter}`;
  const [kind, settings] = Object.entries(exporter as Toml)[0] ?? [];
  const endpoint = isObject(settings) ? settings.endpoint : undefined;
  return typeof endpoint === "string"
    ? `[otel] exporter sends logs to ${endpoint}`
    : `[otel] exporter is ${String(kind)}`;
}

function warningsFor(otel: Toml): string[] {
  const flags: [string, string][] = [
    ["log_user_prompt", "prompt text"],
    ["log_agent_responses", "response text"],
  ];
  return flags
    .filter(([key]) => otel[key] === true)
    .map(
      ([key, what]) =>
        `${key} is on, so Codex sends ${what}. prxmpt drops it on arrival, but it still leaves your machine.`,
    );
}

/** The [otel] table's header and where its body ends, if written as a table. */
function otelTable(text: string) {
  const header = OTEL_HEADER.exec(text);
  if (!header) return null;
  const bodyStart = header.index + header[0].length;
  const next = TABLE_HEADER.exec(text.slice(bodyStart));
  return { bodyStart, bodyEnd: next ? bodyStart + next.index : text.length };
}

function markers(text: string) {
  const start = START_LINE.exec(text);
  const end = END_LINE.exec(text);
  if (!start || !end || end.index < start.index) return null;
  return { start: start.index, end: end.index + end[0].length };
}

/**
 * What connecting would do to config.toml. An exporter pointed anywhere else
 * is a conflict unless `replace` is set; then its line is swapped out and
 * remembered so disconnect can put it back.
 */
export function planCodex(
  text: string | null,
  target: { origin: string; token: string },
  { replace = false }: { replace?: boolean } = {},
): CodexPlan {
  const source = text ?? "";
  let doc: Toml;
  try {
    doc = parse(source);
  } catch {
    return { kind: "invalid", reason: "it isn't valid TOML" };
  }

  const otel = isObject(doc.otel) ? doc.otel : {};
  const exporter = otel.exporter;
  const endpoint = codexEndpoint(target.origin);
  const isOurs =
    isObject(exporter) &&
    isObject(exporter["otlp-http"]) &&
    exporter["otlp-http"].endpoint === endpoint;
  const isOff = exporter === undefined || exporter === "none";
  if (!isOurs && !isOff && !replace) {
    return { kind: "conflict", found: [describe(exporter)] };
  }

  const line = exporterLine(target);
  const ourExporter = JSON.stringify(parse(line).exporter);
  const connected = isOurs && JSON.stringify(exporter) === ourExporter;
  const warnings = warningsFor(otel);
  const record: CodexRecord = {};
  let next: string;
  const existing = markers(source);

  const header =
    existing !== null &&
    /^\[otel\]$/m.test(source.slice(existing.start, existing.end));

  // Settings the user chose themselves, outside prxmpt's block, are theirs.
  const own = existing
    ? parse(
        source.slice(0, existing.start) +
          (header ? "[otel]\n" : "") +
          source.slice(existing.end),
      ).otel
    : doc.otel;
  const lines = [
    line,
    ...Object.entries(LESS_DETAIL)
      .filter(([key]) => !isObject(own) || own[key] === undefined)
      .map(([, setting]) => setting),
  ];

  if (existing) {
    next =
      source.slice(0, existing.start) +
      block(header ? ["[otel]", ...lines] : lines) +
      source.slice(existing.end);
  } else if (doc.otel === undefined) {
    record.spacer = source === "" ? "" : source.endsWith("\n") ? "\n" : "\n\n";
    next = source + record.spacer + block(["[otel]", ...lines]);
  } else {
    const table = otelTable(source);
    if (!table) {
      return {
        kind: "invalid",
        reason:
          "its otel settings aren't written as an [otel] table, so add the exporter by hand",
      };
    }
    const body = source.slice(table.bodyStart, table.bodyEnd);
    const current = exporter === undefined ? null : EXPORTER_LINE.exec(body);
    if (exporter !== undefined && !current) {
      return {
        kind: "invalid",
        reason:
          "its [otel] exporter is spread over several tables, so replace it by hand",
      };
    }
    if (current) {
      const at = table.bodyStart + current.index;
      const lineEnd = at + current[0].length;
      record.replaced = current[0];
      next =
        source.slice(0, at) +
        block(lines) +
        source.slice(source[lineEnd] === "\n" ? lineEnd + 1 : lineEnd);
    } else {
      next =
        source.slice(0, table.bodyStart) +
        block(lines) +
        source.slice(table.bodyStart);
    }
  }

  if (next === source) return { kind: "unchanged", warnings };

  // Never hand back a file Codex can't read, or one that doesn't do the job.
  try {
    const check = parse(next).otel;
    if (!isObject(check) || JSON.stringify(check.exporter) !== ourExporter)
      throw new Error("merge");
  } catch {
    return {
      kind: "invalid",
      reason:
        "prxmpt couldn't merge into it safely, so add the exporter by hand",
    };
  }
  return { kind: "change", text: next, record, warnings, connected };
}

/** Takes prxmpt's block back out, restoring any line it replaced. */
export function undoCodex(
  text: string | null,
  record: CodexRecord,
  { existed }: { existed: boolean },
): { kind: "restored"; text: string | null } {
  if (text === null) return { kind: "restored", text: null };
  const found = markers(text);
  if (!found) return { kind: "restored", text };

  let before = text.slice(0, found.start);
  if (record.spacer && before.endsWith(record.spacer)) {
    before = before.slice(0, -record.spacer.length);
  }
  const restored =
    before +
    (record.replaced !== undefined ? `${record.replaced}\n` : "") +
    text.slice(found.end);
  if (!existed && restored.trim() === "")
    return { kind: "restored", text: null };
  return { kind: "restored", text: restored };
}
