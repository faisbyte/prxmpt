// ~/.prxmpt/config.json: which server, where the token is kept, and exactly
// what connect changed, so disconnect can undo it.

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { SettingsEdit } from "./claude-settings";
import type { CodexRecord } from "./codex-config";

export type Connection = {
  file: string;
  /** Whether the file existed before prxmpt first changed it. */
  existed: boolean;
  /** A copy of the file from before prxmpt first changed it. */
  backup: string | null;
  /**
   * SHA-256 of what prxmpt last wrote, to tell whether it was edited since.
   * Null once a connect found the file edited: from then on the backup is out
   * of date and disconnect undoes prxmpt's settings one by one.
   */
  written: string | null;
};

export type State = {
  server?: string;
  store?: "keychain" | "file";
  claude_code?: Connection & { edits: SettingsEdit[] };
  codex?: Connection & { record: CodexRecord };
};

export async function loadState(path: string): Promise<State> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as State;
  } catch {
    return {};
  }
}

export async function saveState(path: string, state: State) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

export const clearState = (path: string) => rm(path, { force: true });
