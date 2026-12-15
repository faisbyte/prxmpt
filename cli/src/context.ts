// Everything the CLI does to the outside world goes through a Context, so
// tests can run it against a temporary HOME and a fake server.

import { spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir, hostname } from "node:os";
import { delimiter, join } from "node:path";
import { createInterface } from "node:readline/promises";

import { run, type Runner } from "./token-store";

export type Context = {
  home: string;
  env: Record<string, string | undefined>;
  platform: NodeJS.Platform;
  hostname: string;
  /** Whether there is a person at the terminal to answer questions. */
  interactive: boolean;
  print(line?: string): void;
  ask(question: string): Promise<string>;
  fetch: (url: URL, init?: RequestInit) => Promise<Response>;
  openBrowser(url: string): Promise<void>;
  sleep(ms: number): Promise<void>;
  now(): Date;
  /** Whether a program is on the PATH. */
  has(program: string): boolean;
  run: Runner;
  /** Claude Code's managed settings file, set by an organization's admins. */
  managedSettingsPath: string;
};

export function paths(ctx: Context) {
  const prxmpt = ctx.env.PRXMPT_HOME ?? join(ctx.home, ".prxmpt");
  const claude = ctx.env.CLAUDE_CONFIG_DIR ?? join(ctx.home, ".claude");
  const codex = ctx.env.CODEX_HOME ?? join(ctx.home, ".codex");
  return {
    prxmpt,
    state: join(prxmpt, "config.json"),
    backups: join(prxmpt, "backups"),
    claude,
    claudeSettings: join(claude, "settings.json"),
    codex,
    codexConfig: join(codex, "config.toml"),
  };
}

const MANAGED_SETTINGS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: "/Library/Application Support/ClaudeCode/managed-settings.json",
  linux: "/etc/claude-code/managed-settings.json",
  win32: "C:\\Program Files\\ClaudeCode\\managed-settings.json",
};

function onPath(program: string) {
  const extensions = process.platform === "win32" ? [".exe", ".cmd", ""] : [""];
  return (process.env.PATH ?? "").split(delimiter).some((dir) =>
    extensions.some((ext) => {
      try {
        accessSync(join(dir, program + ext), constants.X_OK);
        return true;
      } catch {
        return false;
      }
    }),
  );
}

function openUrl(url: string): Promise<void> {
  const [cmd, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => resolve());
    child.unref();
    resolve();
  });
}

export function realContext(): Context {
  return {
    home: homedir(),
    env: process.env,
    platform: process.platform,
    hostname: hostname(),
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    print: (line = "") => process.stdout.write(`${line}\n`),
    async ask(question) {
      const rl = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        return (await rl.question(question)).trim();
      } finally {
        rl.close();
      }
    },
    fetch: globalThis.fetch,
    openBrowser: openUrl,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => new Date(),
    has: onPath,
    run,
    managedSettingsPath: MANAGED_SETTINGS[process.platform] ?? "",
  };
}
