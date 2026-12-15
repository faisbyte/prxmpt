// The whole `npx @prxmpt/cli` flow against the e2e server: the built CLI bundle
// runs with HOME in a temporary folder and a minimal environment, so no real
// Claude Code or Codex config, and no real keychain, is ever touched.

import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { expect, test } from "@playwright/test";

import { realBatches, signIn, sql, uniqueHandle } from "./helpers";

const SERVER = "http://localhost:3100";
const BUNDLE = join(import.meta.dirname, "..", "cli", "dist", "prxmpt.mjs");
const MARK = "E2E-SECRET-PROMPT-3f9c";
const TOKEN_PATTERN = /prxmpt_[\w-]{20,}/;

const CLAUDE_SETTINGS = `{\n  "model": "opus",\n  "env": {\n    "DISABLE_AUTOUPDATER": "1"\n  }\n}\n`;
const CODEX_CONFIG = `model = "gpt-5-codex"\n\n[tui]\nnotifications = true\n`;

let home: string;

test.beforeAll(() => {
  execFileSync("pnpm", ["cli:build"], { stdio: "ignore" });
});

test.beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "prxmpt-e2e-home-"));
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), text);
  };
  const ago = (hours: number) =>
    new Date(Date.now() - hours * 3_600_000).toISOString();
  const line = (o: unknown) => `${JSON.stringify(o)}\n`;

  put(".claude/settings.json", CLAUDE_SETTINGS);
  put(".codex/config.toml", CODEX_CONFIG);
  put(
    ".claude/projects/-Users-ana-code/s1.jsonl",
    [72, 48, 1]
      .map((h, i) =>
        line({
          type: "user",
          uuid: `u${i}`,
          sessionId: `s${i}`,
          timestamp: ago(h),
          message: {
            role: "user",
            content: `${MARK} rename the billing tables and fix the tests`,
          },
        }),
      )
      .join(""),
  );
  put(
    ".codex/sessions/2026/01/01/rollout-a.jsonl",
    [
      {
        timestamp: ago(30),
        type: "session_meta",
        payload: { id: "c1", cwd: "/x", instructions: MARK },
      },
      {
        timestamp: ago(30),
        type: "turn_context",
        payload: { model: "gpt-5-codex" },
      },
      {
        timestamp: ago(30),
        type: "event_msg",
        payload: { type: "user_message", message: `${MARK} add a migration` },
      },
      {
        timestamp: ago(30),
        type: "response_item",
        payload: {
          type: "function_call",
          name: "shell",
          arguments: MARK,
          call_id: "1",
        },
      },
    ]
      .map(line)
      .join(""),
  );
});

test.afterEach(() => rmSync(home, { recursive: true, force: true }));

/** Runs the CLI bundle; `onOutput` sees stdout as it arrives. */
function prxmpt(args: string[], onOutput?: (text: string) => void) {
  const child = spawn(process.execPath, [BUNDLE, ...args], {
    env: {
      NODE_ENV: "production",
      PATH: process.env.PATH,
      HOME: home,
      PRXMPT_TOKEN_STORE: "file",
      PRXMPT_NO_BROWSER: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => {
    output += chunk.toString();
    onOutput?.(output);
  });
  child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
  return new Promise<{ code: number | null; output: string }>((resolve) =>
    child.on("close", (code) => resolve({ code, output })),
  );
}

test("npx @prxmpt/cli signs in, connects, backfills, and disconnect undoes it", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const handle = uniqueHandle("cli");
  const { id } = await signIn(page, { handle });

  // 1. The guided flow: approve the code the terminal shows.
  let approving: Promise<void> | undefined;
  const setup = await prxmpt(["--server", SERVER, "--yes"], (output) => {
    const code = /Code: ([A-Z]{4}-[A-Z]{4})/.exec(output)?.[1];
    if (code && !approving) {
      approving = (async () => {
        await page.goto(`/device?code=${code}`);
        await page.getByRole("button", { name: "Approve" }).click();
        await expect(page.getByRole("status")).toContainText("Approved");
      })();
    }
  });
  await approving;
  expect(setup.output).toContain(`Signed in as @${handle}`);
  expect(setup.code).toBe(0);
  expect(setup.output).not.toMatch(TOKEN_PATTERN);
  expect(setup.output).not.toContain(MARK);

  // The token is in a private file, and in each tool's exporter config.
  const tokenFile = join(home, ".prxmpt", "token");
  expect(statSync(tokenFile).mode & 0o777).toBe(0o600);
  const token = readFileSync(tokenFile, "utf8").trim();
  const settings = JSON.parse(
    readFileSync(join(home, ".claude", "settings.json"), "utf8"),
  ) as {
    model: string;
    env: Record<string, string>;
  };
  expect(settings.model).toBe("opus");
  expect(settings.env).toMatchObject({
    DISABLE_AUTOUPDATER: "1",
    OTEL_EXPORTER_OTLP_ENDPOINT: `${SERVER}/api/otlp`,
    OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer ${token}`,
  });
  expect(settings.env.OTEL_LOG_USER_PROMPTS).toBeUndefined();
  const codex = readFileSync(join(home, ".codex", "config.toml"), "utf8");
  expect(codex.startsWith(CODEX_CONFIG)).toBe(true);
  expect(codex).toContain(`${SERVER}/api/otlp/v1/logs`);

  // History arrived as counts only, marked as backfilled.
  const rows = await sql<
    { kind: string; from_otel: boolean; prompts: number }[]
  >`
    SELECT s.kind, d.from_otel, d.prompts_substantive AS prompts
    FROM daily_activity d JOIN sources s ON s.id = d.source_id
    WHERE d.user_id = ${id}`;
  expect(
    rows.filter((r) => r.kind === "claude_code").length,
  ).toBeGreaterThanOrEqual(2);
  expect(rows.some((r) => r.kind === "codex")).toBe(true);
  expect(rows.every((r) => !r.from_otel)).toBe(true);
  const dump = await sql<{ row: string }[]>`
    SELECT row_to_json(t)::text AS row FROM daily_activity t WHERE user_id = ${id}
    UNION ALL SELECT row_to_json(t)::text FROM sources t WHERE user_id = ${id}
    UNION ALL SELECT row_to_json(t)::text FROM device_authorizations t WHERE user_id = ${id}`;
  expect(dump.map((r) => r.row).join("\n")).not.toContain(MARK);

  // 2. Live OTel data for today, then a second backfill: today is left alone.
  for (const { path, body } of await realBatches()) {
    await request.post(`/api/otlp/v1/${path}`, {
      headers: { authorization: `Bearer ${token}` },
      data: body,
    });
  }
  const again = await prxmpt(["backfill", "--yes"]);
  expect(again.code).toBe(0);
  expect(again.output).toContain(
    "left alone because live data already covers them",
  );

  // 3. Status.
  const status = await prxmpt(["status"]);
  expect(status.output).toContain(`Signed in as @${handle}`);
  expect(status.output).toContain("Claude Code: connected, last event");
  expect(status.output).toContain("Codex: connected");

  // 4. Disconnect: the files are as they were, and the token is dead.
  const off = await prxmpt(["disconnect", "--yes"]);
  expect(off.code).toBe(0);
  expect(readFileSync(join(home, ".claude", "settings.json"), "utf8")).toBe(
    CLAUDE_SETTINGS,
  );
  expect(readFileSync(join(home, ".codex", "config.toml"), "utf8")).toBe(
    CODEX_CONFIG,
  );
  expect(existsSync(tokenFile)).toBe(false);
  const [revoked] = await sql<{ revoked: boolean }[]>`
    SELECT revoked_at IS NOT NULL AS revoked FROM api_tokens WHERE user_id = ${id}`;
  expect(revoked!.revoked).toBe(true);
  expect((await prxmpt(["status"])).output).toContain("Not signed in");
});

test("--dry-run shows the exact upload and sends nothing", async ({ page }) => {
  test.setTimeout(60_000);
  const { id } = await signIn(page, { handle: uniqueHandle("dry") });
  let approving: Promise<void> | undefined;
  await prxmpt(["login", "--server", SERVER], (output) => {
    const code = /Code: ([A-Z]{4}-[A-Z]{4})/.exec(output)?.[1];
    if (code && !approving) {
      approving = (async () => {
        await page.goto(`/device?code=${code}`);
        await page.getByRole("button", { name: "Approve" }).click();
        await expect(page.getByRole("status")).toContainText("Approved");
      })();
    }
  });
  await approving;

  const dry = await prxmpt(["backfill", "--dry-run"]);
  expect(dry.code).toBe(0);
  expect(dry.output).toContain(`POST ${SERVER}/api/cli/backfill`);
  expect(dry.output).toContain('"source": "claude_code"');
  expect(dry.output).not.toContain(MARK);
  const [count] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM daily_activity WHERE user_id = ${id}`;
  expect(count!.n).toBe(0);
});
