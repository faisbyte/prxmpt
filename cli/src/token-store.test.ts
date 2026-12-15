import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import {
  fileStore,
  keychainStore,
  openStore,
  type Runner,
} from "./token-store";

const TOKEN = "prxmpt_abc123";
const ACCOUNT = "https://prxmpt.example";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "prxmpt-store-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A fake `security` / `secret-tool` that keeps one secret in memory. */
function fakeKeychain({ fails = false } = {}) {
  const calls: { cmd: string; args: string[]; input?: string }[] = [];
  let secret: string | null = null;
  const run: Runner = (cmd, args, input) => {
    calls.push({ cmd, args, input });
    if (fails) return Promise.resolve({ code: 1, stdout: "" });
    const text = [cmd, ...args, input ?? ""].join(" ");
    if (/add-generic-password|store/.test(text)) {
      secret = /-w (\S+)/.exec(input ?? "")?.[1] ?? input ?? null;
      return Promise.resolve({ code: 0, stdout: "" });
    }
    if (/find-generic-password|lookup/.test(text)) {
      return Promise.resolve(
        secret ? { code: 0, stdout: `${secret}\n` } : { code: 44, stdout: "" },
      );
    }
    secret = null;
    return Promise.resolve({ code: 0, stdout: "" });
  };
  return { run, calls };
}

describe("fileStore", () => {
  test("keeps the token in a file only the user can read", async () => {
    const store = fileStore(join(dir, ".prxmpt"));
    expect(await store.get()).toBeNull();
    await store.set(TOKEN);
    expect(await store.get()).toBe(TOKEN);
    expect(statSync(join(dir, ".prxmpt", "token")).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, ".prxmpt")).mode & 0o777).toBe(0o700);
    await store.delete();
    expect(await store.get()).toBeNull();
  });
});

describe("keychainStore", () => {
  test.each(["darwin", "linux"] as const)(
    "on %s the token goes in through stdin, never as an argument",
    async (platform) => {
      const { run, calls } = fakeKeychain();
      const store = keychainStore(platform, ACCOUNT, run);
      await store.set(TOKEN);
      expect(await store.get()).toBe(TOKEN);
      for (const call of calls)
        expect(call.args.join(" ")).not.toContain(TOKEN);
      expect(calls[0]!.input).toContain(TOKEN);
      await store.delete();
      expect(await store.get()).toBeNull();
    },
  );

  test("a failing keychain throws on set", async () => {
    const store = keychainStore(
      "darwin",
      ACCOUNT,
      fakeKeychain({ fails: true }).run,
    );
    await expect(store.set(TOKEN)).rejects.toThrow("keychain");
  });
});

describe("openStore", () => {
  const options = (
    overrides: Partial<Parameters<typeof openStore>[0]> = {},
  ) => ({
    platform: "darwin" as NodeJS.Platform,
    env: {},
    dir: join(dir, ".prxmpt"),
    account: ACCOUNT,
    run: fakeKeychain().run,
    has: () => true,
    ...overrides,
  });

  test("uses the keychain where there is one", () => {
    expect(openStore(options()).kind).toBe("keychain");
  });

  test("PRXMPT_TOKEN_STORE=file forces the file", () => {
    expect(
      openStore(options({ env: { PRXMPT_TOKEN_STORE: "file" } })).kind,
    ).toBe("file");
  });

  test("Linux without secret-tool and Windows use the file", () => {
    expect(
      openStore(options({ platform: "linux", has: () => false })).kind,
    ).toBe("file");
    expect(openStore(options({ platform: "win32" })).kind).toBe("file");
  });
});
