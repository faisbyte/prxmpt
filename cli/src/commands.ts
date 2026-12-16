import { createHash } from "node:crypto";
import {
  constants,
  copyFile,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import type { BackfillBody } from "../../src/lib/cli-api";
import {
  BACKFILL_SOURCES,
  DEFAULT_SERVER,
  NPX_COMMAND,
  SOURCE_LABELS as TOOLS,
  type BackfillSource as Tool,
} from "../../src/lib/cli-constants";
import { plural } from "../../src/lib/format";
import { formatUserCode, parseUserCode } from "../../src/lib/user-code";

import { api, ApiError } from "./api";
import {
  planClaude,
  undoClaude,
  type ClaudePlan,
  type SettingsEdit,
} from "./claude-settings";
import { planCodex, undoCodex, type CodexPlan } from "./codex-config";
import { paths, type Context } from "./context";
import { readHistory } from "./history";
import { clearState, loadState, saveState, type State } from "./state";
import { fileStore, openStore } from "./token-store";

export type Options = {
  server?: string;
  yes: boolean;
  dryRun: boolean;
  replace: boolean;
  browser: boolean;
};

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** Copies a file into ~/.prxmpt/backups under a new name, and returns it. */
async function backUp(ctx: Context, dir: string, name: string, file: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const stamp = ctx.now().toISOString().replace(/[:.]/g, "-");
  for (let n = 1; ; n++) {
    const path = join(dir, `${name}-${stamp}${n > 1 ? `-${n}` : ""}`);
    try {
      await copyFile(file, path, constants.COPYFILE_EXCL);
      return path;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
}

async function readText(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}

/** Shared setup: the server, the saved token and the state file. */
async function session(ctx: Context, options: Pick<Options, "server">) {
  const p = paths(ctx);
  const state = await loadState(p.state);
  const server = (
    options.server ??
    ctx.env.PRXMPT_SERVER ??
    state.server ??
    DEFAULT_SERVER
  ).replace(/\/+$/, "");
  const store =
    state.store === "file"
      ? fileStore(p.prxmpt)
      : openStore({ ...ctx, dir: p.prxmpt, account: server });
  const token = state.server === server ? await store.get() : null;
  const tilde = (path: string) =>
    path.startsWith(ctx.home) ? `~${path.slice(ctx.home.length)}` : path;
  /** Text safe to show: the token never appears in output. */
  const hide = (text: string) =>
    token ? text.replaceAll(token, "<your prxmpt token>") : text;
  return { p, state, server, store, token, tilde, hide };
}

type Session = Awaited<ReturnType<typeof session>>;

async function confirm(ctx: Context, options: Options, question: string) {
  if (options.yes) return true;
  if (!ctx.interactive) {
    ctx.print(
      "Nothing was changed. Run again with --yes to go ahead without a prompt.",
    );
    return false;
  }
  return /^y(es)?$/i.test(await ctx.ask(`${question} [y/N] `));
}

function requireToken(
  ctx: Context,
  s: Session,
): s is Session & { token: string } {
  if (s.token) return true;
  ctx.print(`Not signed in to ${s.server}. Run ${NPX_COMMAND} login first.`);
  return false;
}

// login ---------------------------------------------------------------------

/** What a prxmpt token looks like. Anything else is refused before it is stored. */
const TOKEN_FORMAT = /^[\w-]{1,256}$/;

const EXPIRED = `The code expired before it was approved. Run ${NPX_COMMAND} login to get a new one.`;
const LOGIN_ERRORS: Record<string, string> = {
  access_denied: "The request was denied in the browser. Nothing was saved.",
  expired_token: EXPIRED,
  authorization_pending: EXPIRED, // still pending at the deadline
};

export async function login(ctx: Context, options: Options): Promise<number> {
  const s = await session(ctx, options);
  const client = api(ctx, s.server);
  const flow = await client.startLogin(ctx.hostname);

  // The link is built here, not taken from the response, so the browser only
  // ever opens this server's own /device page.
  const userCode = parseUserCode(flow.user_code);
  if (!userCode) {
    ctx.print("The server sent a code prxmpt can't use.");
    return 1;
  }
  const shown = formatUserCode(userCode);
  const page = new URL(`/device?code=${shown}`, s.server).href;

  ctx.print(
    "To sign in, open this page and check that it shows the same code:",
  );
  ctx.print();
  ctx.print(`  ${page}`);
  ctx.print(`  Code: ${shown}`);
  ctx.print();
  if (options.browser) await ctx.openBrowser(page);
  ctx.print("Waiting for you to approve in the browser…");

  let interval = flow.interval * 1000;
  const deadline = ctx.now().getTime() + flow.expires_in * 1000;
  let token: string | null = null;
  while (!token) {
    await ctx.sleep(interval);
    try {
      token = (await client.pollLogin(flow.device_code)).access_token;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === "authorization_pending" && ctx.now().getTime() < deadline)
        continue;
      if (code === "slow_down") {
        interval += 5000;
        continue;
      }
      ctx.print(
        e instanceof ApiError && !code
          ? e.message
          : (LOGIN_ERRORS[code ?? ""] ??
              `That code can't be used again. Run ${NPX_COMMAND} login to get a new one.`),
      );
      return 1;
    }
  }

  if (!TOKEN_FORMAT.test(token)) {
    ctx.print("The server sent a token prxmpt can't use. Nothing was saved.");
    return 1;
  }

  let store = s.store;
  try {
    await store.set(token);
  } catch {
    // No usable keychain (a headless Linux box, say): use the private file.
    store = fileStore(s.p.prxmpt);
    await store.set(token);
  }
  await saveState(s.p.state, {
    ...s.state,
    server: s.server,
    store: store.kind,
  });

  const me = await api(ctx, s.server, token).status();
  ctx.print(
    me.handle
      ? `Signed in as @${me.handle}. The token is saved in ${store.kind === "keychain" ? "your keychain" : s.tilde(join(s.p.prxmpt, "token"))}.`
      : `Signed in. Choose a handle at ${s.server}/onboarding to get a public profile.`,
  );
  return 0;
}

// connect -------------------------------------------------------------------

type Step =
  | {
      tool: "claude_code";
      file: string;
      before: string | null;
      plan: ClaudePlan & { kind: "change" };
    }
  | {
      tool: "codex";
      file: string;
      before: string | null;
      plan: CodexPlan & { kind: "change" };
    };

/** Keys in managed settings that pin Claude Code's telemetry destination. */
const MANAGED_KEYS = [
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_HEADERS",
  "OTEL_EXPORTER_OTLP_LOGS_ENDPOINT",
  "OTEL_EXPORTER_OTLP_METRICS_ENDPOINT",
];
const SHELL_KEYS = [
  ...MANAGED_KEYS,
  "OTEL_EXPORTER_OTLP_PROTOCOL",
  "OTEL_LOGS_EXPORTER",
  "OTEL_METRICS_EXPORTER",
];

async function managedTelemetry(ctx: Context): Promise<string | null> {
  const text = ctx.managedSettingsPath
    ? await readText(ctx.managedSettingsPath)
    : null;
  if (!text) return null;
  try {
    const env =
      (JSON.parse(text) as { env?: Record<string, unknown> }).env ?? {};
    return MANAGED_KEYS.find((k) => env[k] !== undefined) ?? null;
  } catch {
    return null;
  }
}

function installed(ctx: Context, tool: Tool) {
  const p = paths(ctx);
  return (
    existsSync(tool === "claude_code" ? p.claude : p.codex) ||
    ctx.has(tool === "claude_code" ? "claude" : "codex")
  );
}

function describeEdit(edit: SettingsEdit) {
  const key = edit.path.join(".");
  const show = (v: unknown) => JSON.stringify(v);
  if (edit.value === undefined)
    return `  - ${key} (was ${show(edit.previous)})`;
  if (typeof edit.value === "object") return `  + ${key}`;
  return edit.previous === undefined
    ? `  + ${key} = ${show(edit.value)}`
    : `  ~ ${key}: ${show(edit.previous)} → ${show(edit.value)}`;
}

/** Asks what to do about another collector; true means replace it. */
async function resolveConflict(
  ctx: Context,
  options: Options,
  tool: Tool,
  found: string[],
) {
  ctx.print(
    `${TOOLS[tool]} already sends telemetry somewhere else, perhaps to your employer's collector:`,
  );
  for (const line of found) ctx.print(`  ${line}`);
  ctx.print(
    `${TOOLS[tool]} sends to one place at a time. prxmpt leaves this alone unless you replace it, and disconnect puts it back.`,
  );
  if (options.replace) return true;
  if (options.yes || !ctx.interactive) {
    ctx.print(
      `Skipped ${TOOLS[tool]}. Run ${NPX_COMMAND} connect --replace to replace it.`,
    );
    return false;
  }
  const answer = await ctx.ask(
    "Keep it, or replace it with prxmpt? [keep/replace] ",
  );
  if (/^r(eplace)?$/i.test(answer)) return true;
  ctx.print(`Skipped ${TOOLS[tool]}.`);
  return false;
}

export async function connect(ctx: Context, options: Options): Promise<number> {
  const s = await session(ctx, options);
  if (!requireToken(ctx, s)) return 1;
  const target = { origin: s.server, token: s.token };
  const steps: Step[] = [];

  if (!installed(ctx, "claude_code"))
    ctx.print("Claude Code isn't installed, skipped.");
  else {
    const managed = await managedTelemetry(ctx);
    for (const key of SHELL_KEYS.filter((k) => ctx.env[k] !== undefined)) {
      ctx.print(
        `${key} is set in your shell, and the shell wins over settings.json. Unset it, or Claude Code keeps using it.`,
      );
    }
    if (managed) {
      ctx.print(
        `Skipped Claude Code: its telemetry is managed by your organization (managed settings set ${managed}), which overrides your own settings.`,
      );
    } else {
      const file = s.p.claudeSettings;
      const before = await readText(file);
      let plan = planClaude(before, target);
      if (
        plan.kind === "conflict" &&
        (await resolveConflict(ctx, options, "claude_code", plan.found))
      ) {
        plan = planClaude(before, target, { replace: true });
      }
      if (plan.kind === "invalid")
        ctx.print(
          `Skipped Claude Code: ${s.tilde(file)} can't be changed safely because ${plan.reason}.`,
        );
      if (plan.kind === "unchanged") {
        ctx.print("Claude Code is already connected.");
        for (const warning of plan.warnings) ctx.print(warning);
      }
      if (plan.kind === "change")
        steps.push({ tool: "claude_code", file, before, plan });
    }
  }

  if (!installed(ctx, "codex")) ctx.print("Codex isn't installed, skipped.");
  else {
    const file = s.p.codexConfig;
    const before = await readText(file);
    let plan = planCodex(before, target);
    if (
      plan.kind === "conflict" &&
      (await resolveConflict(ctx, options, "codex", plan.found))
    ) {
      plan = planCodex(before, target, { replace: true });
    }
    if (plan.kind === "invalid")
      ctx.print(
        `Skipped Codex: ${s.tilde(file)} can't be changed safely because ${plan.reason}.`,
      );
    if (plan.kind === "unchanged") {
      ctx.print("Codex is already connected.");
      for (const warning of plan.warnings) ctx.print(warning);
    }
    if (plan.kind === "change")
      steps.push({ tool: "codex", file, before, plan });
  }

  if (steps.length === 0) return 0;

  ctx.print();
  for (const step of steps) {
    ctx.print(
      `${TOOLS[step.tool]}: ${s.tilde(step.file)}${step.before === null ? " (new file)" : ""}`,
    );
    if (step.tool === "claude_code")
      for (const edit of step.plan.edits) ctx.print(s.hide(describeEdit(edit)));
    else {
      const added = step.plan.text
        .split("\n")
        .filter((l) => !(step.before ?? "").split("\n").includes(l));
      for (const line of added) if (line) ctx.print(s.hide(`  + ${line}`));
      if (step.plan.record.replaced)
        ctx.print(s.hide(`  - ${step.plan.record.replaced}`));
    }
    for (const warning of step.plan.warnings) ctx.print(`  ${warning}`);
  }
  ctx.print(
    "prxmpt keeps daily counts only, and never turns on prompt logging. Other details the exporters send, such as your account email, are dropped on arrival.",
  );
  if (steps.some((step) => step.tool === "codex"))
    ctx.print(
      "Codex also sends the arguments of each tool call, such as commands, and has no setting to stop that. Those are dropped on arrival too.",
    );
  ctx.print();
  if (
    !(await confirm(
      ctx,
      options,
      `Write these changes? A copy of each file goes to ${s.tilde(s.p.backups)} first.`,
    ))
  ) {
    return 0;
  }

  const state: State = { ...s.state };
  for (const step of steps) {
    const backup =
      step.before === null
        ? null
        : await backUp(
            ctx,
            s.p.backups,
            `${step.tool}-${basename(step.file)}`,
            step.file,
          );
    await mkdir(dirname(step.file), { recursive: true });
    await writeFile(
      step.file,
      step.plan.text,
      step.before === null ? { mode: 0o600 } : {},
    );

    const written = sha256(step.plan.text);
    // Connecting again: the first backup still stands for disconnect only if
    // the file was exactly as prxmpt left it.
    const known = state[step.tool];
    const stillOurs =
      known?.written != null && sha256(step.before ?? "") === known.written;
    const first = {
      file: step.file,
      existed: step.before !== null,
      backup,
      written,
    };
    if (step.tool === "claude_code") {
      const k = state.claude_code;
      state.claude_code = k
        ? {
            ...k,
            written: stillOurs ? written : null,
            edits: [...k.edits, ...step.plan.edits],
          }
        : { ...first, edits: step.plan.edits };
    } else {
      const k = state.codex;
      state.codex = k
        ? { ...k, written: stillOurs ? written : null }
        : { ...first, record: step.plan.record };
    }
    ctx.print(
      `Connected ${TOOLS[step.tool]}. Restart open sessions so they pick it up.`,
    );
  }
  await saveState(s.p.state, state);
  return 0;
}

// disconnect ----------------------------------------------------------------

export async function disconnect(
  ctx: Context,
  options: Options,
): Promise<number> {
  const s = await session(ctx, options);
  const connections = (["claude_code", "codex"] as const).filter(
    (t) => s.state[t],
  );
  if (connections.length === 0 && !s.token) {
    ctx.print("Nothing to disconnect.");
    return 0;
  }

  const actions: {
    tool: Tool;
    describe: string;
    apply: () => Promise<void>;
  }[] = [];
  for (const tool of connections) {
    const c = s.state[tool]!;
    const current = await readText(c.file);
    if (current === null) continue;
    if (c.written !== null && sha256(current) === c.written) {
      actions.push({
        tool,
        describe: c.backup
          ? `${s.tilde(c.file)} goes back to its copy from before prxmpt changed it`
          : `${s.tilde(c.file)} is deleted: prxmpt created it`,
        apply: () =>
          c.backup ? copyFile(c.backup, c.file) : rm(c.file, { force: true }),
      });
      continue;
    }
    const undone =
      tool === "claude_code"
        ? undoClaude(current, s.state.claude_code!.edits, {
            existed: c.existed,
          })
        : undoCodex(current, s.state.codex!.record, { existed: c.existed });
    if (undone.kind === "invalid") {
      ctx.print(
        `${s.tilde(c.file)} was changed since and ${undone.reason}, so remove prxmpt's settings by hand.`,
      );
      continue;
    }
    actions.push({
      tool,
      describe: `prxmpt's settings come out of ${s.tilde(c.file)}; your other changes since stay`,
      apply: async () => {
        await backUp(ctx, s.p.backups, `${tool}-before-disconnect`, c.file);
        if (undone.text === null) await rm(c.file, { force: true });
        else await writeFile(c.file, undone.text);
      },
    });
  }

  for (const action of actions)
    ctx.print(`${TOOLS[action.tool]}: ${action.describe}.`);
  if (s.token)
    ctx.print(
      `The token this computer uses for ${s.server} is revoked and deleted.`,
    );
  if (!(await confirm(ctx, options, "Go ahead?"))) return 0;

  for (const action of actions) await action.apply();
  if (s.token) {
    try {
      await api(ctx, s.server, s.token).revoke();
    } catch {
      ctx.print(
        `Couldn't reach ${s.server} to revoke the token. Revoke it at ${s.server}/settings/tokens.`,
      );
    }
    await s.store.delete();
  }
  await clearState(s.p.state);
  ctx.print(
    "Disconnected. Restart open Claude Code and Codex sessions so they stop sending.",
  );
  return 0;
}

// backfill ------------------------------------------------------------------

export async function backfill(
  ctx: Context,
  options: Options,
): Promise<number> {
  const s = await session(ctx, options);
  if (!requireToken(ctx, s)) return 1;
  const client = api(ctx, s.server, s.token);
  const { timezone, today } = await client.status();

  const roots: Record<Tool, string> = {
    claude_code: s.p.claude,
    codex: s.p.codex,
  };
  const bodies: BackfillBody[] = [];
  for (const source of BACKFILL_SOURCES) {
    const history = await readHistory(source, roots[source], {
      timezone,
      today,
    });
    if (history.days.length === 0) continue;
    bodies.push({ source, days: history.days });
    const prompts = history.days.reduce(
      (n, d) => n + d.prompts_substantive + d.prompts_short,
      0,
    );
    const sessions = history.days.reduce((n, d) => n + d.agent_sessions, 0);
    ctx.print(
      `${TOOLS[source]}: ${plural(history.days.length, "day")}, ${plural(prompts, "prompt")} and ${plural(sessions, "session")} from ${history.days[0]!.date} to ${history.days.at(-1)!.date}` +
        (history.skippedLines > 0
          ? ` (${plural(history.skippedLines, "unreadable line")} skipped)`
          : ""),
    );
  }
  if (bodies.length === 0) {
    ctx.print(
      `No local history found in ${s.tilde(join(s.p.claude, "projects"))} or ${s.tilde(join(s.p.codex, "sessions"))}.`,
    );
    return 0;
  }

  if (options.dryRun) {
    for (const body of bodies) {
      ctx.print();
      ctx.print(`POST ${s.server}/api/cli/backfill`);
      ctx.print(JSON.stringify(body, null, 2));
    }
    ctx.print();
    ctx.print("Dry run: nothing was sent.");
    return 0;
  }

  ctx.print(
    "Only these daily counts are sent, never prompt text. Run with --dry-run to see the exact data.",
  );
  if (!(await confirm(ctx, options, "Upload them?"))) return 0;
  for (const body of bodies) {
    const { stored, skipped } = await client.backfill(body);
    ctx.print(
      `${TOOLS[body.source]}: ${plural(stored, "day")} uploaded` +
        (skipped.length > 0
          ? `, ${plural(skipped.length, "day")} left alone because live data already covers them`
          : ""),
    );
  }
  return 0;
}

// status --------------------------------------------------------------------

function ago(from: Date, to: Date) {
  const minutes = Math.round((to.getTime() - from.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  if (minutes < 48 * 60)
    return `${plural(Math.round(minutes / 60), "hour")} ago`;
  return `${plural(Math.round(minutes / 1440), "day")} ago`;
}

export async function status(ctx: Context, options: Options): Promise<number> {
  const s = await session(ctx, options);
  if (!s.token) {
    ctx.print(`Not signed in to ${s.server}. Run ${NPX_COMMAND} to set up.`);
    return 0;
  }
  const me = await api(ctx, s.server, s.token).status();
  ctx.print(
    me.handle
      ? `Signed in as @${me.handle} on ${s.server}`
      : `Signed in on ${s.server}, without a handle yet`,
  );
  if (me.handle) ctx.print(`Profile: ${s.server}/${me.handle}`);
  ctx.print();

  const target = { origin: s.server, token: s.token };
  for (const tool of ["claude_code", "codex"] as const) {
    const c = s.state[tool];
    const text = c ? await readText(c.file) : null;
    const plan =
      c && (tool === "claude_code" ? planClaude : planCodex)(text, target);
    const outdated =
      plan?.kind === "change" && "connected" in plan && plan.connected;
    const live = plan?.kind === "unchanged" || outdated;
    const source = me.sources.find((src) => src.kind === tool);
    const state = live
      ? "connected"
      : c
        ? `connected before, but its config changed since; run ${NPX_COMMAND} connect`
        : "not connected";
    const last = source?.lastEventAt
      ? `, last event ${ago(new Date(source.lastEventAt), ctx.now())}`
      : live
        ? ", no live events yet"
        : "";
    ctx.print(`${TOOLS[tool]}: ${state}${last}`);
    if (outdated)
      ctx.print(
        `  Run ${NPX_COMMAND} connect to stop Codex sending command output.`,
      );
    if (source) {
      const t = source.today;
      ctx.print(
        `  Today: ${plural(t.prompts, "prompt")}, ${plural(t.agentMinutes, "agent minute")}, ${plural(t.sessions, "session")}, ${plural(t.toolCalls, "tool call")}`,
      );
    }
  }
  return 0;
}

// the guided flow ---------------------------------------------------------

/** `npx @prxmpt/cli`: sign in if needed, then connect, then upload history. */
export async function setup(ctx: Context, options: Options): Promise<number> {
  const s = await session(ctx, options);
  ctx.print(
    "prxmpt connects Claude Code and Codex to your profile: sign in, connect, then upload your history.",
  );
  ctx.print();

  let signedIn = false;
  if (s.token) {
    try {
      const me = await api(ctx, s.server, s.token).status();
      ctx.print(`Signed in as @${me.handle ?? "(no handle yet)"}.`);
      signedIn = true;
    } catch {
      // The saved token is gone or revoked: sign in again.
    }
  }
  if (!signedIn && (await login(ctx, options)) !== 0) return 1;

  ctx.print();
  if ((await connect(ctx, options)) !== 0) return 1;
  ctx.print();
  return backfill(ctx, options);
}
