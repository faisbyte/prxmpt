// Where the CLI keeps its API token: the OS keychain where there is one,
// otherwise a file only the user can read. The token is never printed, and
// never passed to another program as an argument (ps would show it).

import { spawn } from "node:child_process";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type Runner = (
  cmd: string,
  args: string[],
  input?: string,
) => Promise<{ code: number; stdout: string }>;

export type TokenStore = {
  kind: "keychain" | "file";
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  delete(): Promise<void>;
};

/** Runs a program with `input` on stdin; never rejects. */
export const run: Runner = (cmd, args, input) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "ignore"] });
    let stdout = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.on("error", () => resolve({ code: -1, stdout: "" }));
    child.on("close", (code) => resolve({ code: code ?? -1, stdout }));
    child.stdin.end(input ?? "");
  });

const SERVICE = "prxmpt";

export function fileStore(dir: string): TokenStore {
  const file = join(dir, "token");
  return {
    kind: "file",
    async get() {
      try {
        return (await readFile(file, "utf8")).trim() || null;
      } catch {
        return null;
      }
    },
    async set(token) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await chmod(dir, 0o700);
      await writeFile(file, `${token}\n`, { mode: 0o600 });
      await chmod(file, 0o600);
    },
    async delete() {
      await rm(file, { force: true });
    },
  };
}

/** macOS Keychain through `security`, or the Secret Service through `secret-tool`. */
export function keychainStore(
  platform: "darwin" | "linux",
  account: string,
  runner: Runner,
): TokenStore {
  const quoted = JSON.stringify(account);
  const commands =
    platform === "darwin"
      ? {
          // `security -i` reads its command from stdin, keeping the token off argv.
          set: (token: string) =>
            runner(
              "security",
              ["-i"],
              `add-generic-password -U -s ${SERVICE} -a ${quoted} -w ${token}\n`,
            ),
          get: () =>
            runner("security", [
              "find-generic-password",
              "-s",
              SERVICE,
              "-a",
              account,
              "-w",
            ]),
          delete: () =>
            runner("security", [
              "delete-generic-password",
              "-s",
              SERVICE,
              "-a",
              account,
            ]),
        }
      : {
          set: (token: string) =>
            runner(
              "secret-tool",
              [
                "store",
                "--label=prxmpt",
                "service",
                SERVICE,
                "account",
                account,
              ],
              token,
            ),
          get: () =>
            runner("secret-tool", [
              "lookup",
              "service",
              SERVICE,
              "account",
              account,
            ]),
          delete: () =>
            runner("secret-tool", [
              "clear",
              "service",
              SERVICE,
              "account",
              account,
            ]),
        };

  return {
    kind: "keychain",
    async get() {
      const { code, stdout } = await commands.get();
      return code === 0 ? stdout.trim() || null : null;
    },
    async set(token) {
      const { code } = await commands.set(token);
      if (code !== 0) throw new Error("The keychain refused the token.");
    },
    async delete() {
      await commands.delete();
    },
  };
}

export function openStore({
  platform,
  env,
  dir,
  account,
  run: runner,
  has,
}: {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  dir: string;
  account: string;
  run: Runner;
  /** Whether a program is on the PATH. */
  has: (program: string) => boolean;
}): TokenStore {
  if (env.PRXMPT_TOKEN_STORE === "file") return fileStore(dir);
  if (platform === "darwin" && has("security"))
    return keychainStore("darwin", account, runner);
  if (platform === "linux" && has("secret-tool"))
    return keychainStore("linux", account, runner);
  return fileStore(dir);
}
