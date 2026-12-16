import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import type { Context } from "./context";
import { main } from "./main";

const SERVER = "https://prxmpt.example";
const TOKEN = "prxmpt_tok3n";
const MARK = "SECRET-PROMPT-51cd";

type Call = { method: string; origin: string; path: string; body?: unknown };

/** An in-memory prxmpt server, enough for the CLI's five routes. */
function fakeServer({
  decisions = ["authorization_pending", "ok"],
  token = TOKEN,
  page = `${SERVER}/device?code=WDJB-MJHT`,
  userCode = "WDJB-MJHT",
}: {
  decisions?: string[];
  token?: string;
  page?: string;
  userCode?: string;
} = {}) {
  const calls: Call[] = [];
  let revoked = false;
  const queue = [...decisions];
  const reply = (body: unknown, status = 200) =>
    new Response(status === 204 ? null : JSON.stringify(body), { status });

  const fetch = (input: URL, init?: RequestInit) => {
    const url = new URL(input);
    const method = init?.method ?? "GET";
    const body = init?.body
      ? (JSON.parse(init.body as string) as unknown)
      : undefined;
    calls.push({ method, origin: url.origin, path: url.pathname, body });
    const authed =
      !revoked &&
      new Headers(init?.headers).get("authorization") === `Bearer ${TOKEN}`;

    switch (`${method} ${url.pathname}`) {
      case "POST /api/cli/device/code":
        return Promise.resolve(
          reply({
            device_code: "dev-code",
            user_code: userCode,
            verification_uri: `${SERVER}/device`,
            verification_uri_complete: page,
            expires_in: 600,
            interval: 5,
          }),
        );
      case "POST /api/cli/device/token": {
        const next = queue.shift() ?? "ok";
        return Promise.resolve(
          next === "ok"
            ? reply({ access_token: token, token_type: "bearer" })
            : reply({ error: next }, 400),
        );
      }
      case "GET /api/cli/status":
        return Promise.resolve(
          authed
            ? reply({
                handle: "ana",
                timezone: "UTC",
                today: "2026-03-11",
                token: "prxmpt CLI on studio-mac",
                sources: [
                  {
                    kind: "claude_code",
                    label: "Claude Code",
                    lastEventAt: "2026-03-11T11:57:00.000Z",
                    today: {
                      prompts: 12,
                      agentMinutes: 95.5,
                      sessions: 3,
                      toolCalls: 140,
                    },
                  },
                ],
              })
            : reply({ message: "Missing, unknown or revoked token." }, 401),
        );
      case "POST /api/cli/backfill": {
        const days = (body as { days: unknown[] }).days;
        return Promise.resolve(
          authed ? reply({ stored: days.length, skipped: [] }) : reply({}, 401),
        );
      }
      case "DELETE /api/cli/token":
        revoked = true;
        return Promise.resolve(reply(null, 204));
      default:
        return Promise.resolve(reply({}, 404));
    }
  };
  return { fetch, calls };
}

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "prxmpt-home-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

function harness({
  answers = [],
  server = fakeServer(),
  programs = [],
  env = {},
}: {
  answers?: string[];
  server?: ReturnType<typeof fakeServer>;
  programs?: string[];
  env?: Record<string, string>;
} = {}) {
  const out: string[] = [];
  const opened: string[] = [];
  const queue = [...answers];
  const ctx: Context = {
    home,
    env: { PRXMPT_TOKEN_STORE: "file", ...env },
    platform: "darwin",
    hostname: "studio-mac",
    interactive: true,
    print: (line = "") => out.push(line),
    ask: () => Promise.resolve(queue.shift() ?? ""),
    fetch: server.fetch,
    openBrowser: (url) => {
      opened.push(url);
      return Promise.resolve();
    },
    sleep: () => Promise.resolve(),
    now: () => new Date("2026-03-11T12:00:00.000Z"),
    has: (program) => programs.includes(program),
    run: () => Promise.resolve({ code: 1, stdout: "" }),
    managedSettingsPath: join(home, "managed-settings.json"),
  };
  const cli = async (...args: string[]) => {
    const code = await main(args, ctx);
    return { code, output: out.join("\n") };
  };
  return { ctx, cli, out, opened, server };
}

const claudeSettings = () => join(home, ".claude", "settings.json");
const codexConfig = () => join(home, ".codex", "config.toml");
const read = (path: string) => readFileSync(path, "utf8");
const put = (path: string, text: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};

async function signedIn(h: ReturnType<typeof harness>) {
  const { code } = await h.cli("login", "--server", SERVER);
  expect(code).toBe(0);
  h.out.length = 0;
}

const CLAUDE_BEFORE = `{\n  "model": "opus",\n  "env": {\n    "DISABLE_AUTOUPDATER": "1"\n  }\n}\n`;
const CODEX_BEFORE = `model = "gpt-5-codex"\n\n[tui]\nnotifications = true\n`;

describe("login", () => {
  test("uses the public site when no server is given", async () => {
    const h = harness();
    const { code } = await h.cli("login");
    expect(code).toBe(0);
    expect(h.opened).toEqual(["https://prxmpt.xyz/device?code=WDJB-MJHT"]);
    expect(new Set(h.server.calls.map((c) => c.origin))).toEqual(
      new Set(["https://prxmpt.xyz"]),
    );
  });

  test("shows a code, opens the browser, waits for approval and stores the token", async () => {
    const h = harness();
    const { code, output } = await h.cli("login", "--server", SERVER);
    expect(code).toBe(0);
    expect(output).toContain("WDJB-MJHT");
    expect(h.opened).toEqual([`${SERVER}/device?code=WDJB-MJHT`]);
    expect(output).toContain("Signed in as @ana");
    expect(output).not.toContain(TOKEN);
    expect(read(join(home, ".prxmpt", "token")).trim()).toBe(TOKEN);
    expect(h.server.calls[0]!.body).toEqual({ device_name: "studio-mac" });
  });

  test.each([
    ["access_denied", "The request was denied in the browser"],
    ["expired_token", "The code expired"],
  ])("%s ends the login with a message", async (error, message) => {
    const h = harness({ server: fakeServer({ decisions: [error] }) });
    const { code, output } = await h.cli("login", "--server", SERVER);
    expect(code).toBe(1);
    expect(output).toContain(message);
    expect(existsSync(join(home, ".prxmpt", "token"))).toBe(false);
  });

  test("a token that isn't in prxmpt's format is refused and not saved", async () => {
    const h = harness({
      server: fakeServer({ token: "prxmpt_x\ndelete-keychain login.keychain" }),
    });
    const { code, output } = await h.cli("login", "--server", SERVER);
    expect(code).toBe(1);
    expect(output).toContain("The server sent a token prxmpt can't use");
    expect(existsSync(join(home, ".prxmpt", "token"))).toBe(false);
  });

  test.each([
    "https://elsewhere.example/device?code=WDJB-MJHT",
    "file:///Applications/Calculator.app",
    `${SERVER}/device?code=A&calc.exe`,
  ])(
    "links to the server's own device page, whatever link it sends: %s",
    async (page) => {
      const h = harness({ server: fakeServer({ page }) });
      const { code, output } = await h.cli("login", "--server", SERVER);
      expect(code).toBe(0);
      expect(h.opened).toEqual([`${SERVER}/device?code=WDJB-MJHT`]);
      expect(output).not.toContain(page);
    },
  );

  test("a code that isn't in prxmpt's format ends the login", async () => {
    const h = harness({
      server: fakeServer({ userCode: "WDJB-MJHT\u001b[2J" }),
    });
    const { code, output } = await h.cli("login", "--server", SERVER);
    expect(code).toBe(1);
    expect(output).toContain("The server sent a code prxmpt can't use");
    expect(h.opened).toEqual([]);
  });

  test("--no-browser only prints the address", async () => {
    const h = harness();
    await h.cli("login", "--server", SERVER, "--no-browser");
    expect(h.opened).toEqual([]);
  });
});

describe("connect", () => {
  test("needs a login first", async () => {
    const { code, output } = await harness().cli("connect");
    expect(code).toBe(1);
    expect(output).toContain("Run npx @prxmpt/cli login first.");
  });

  test("writes both configs after showing the changes, with the token hidden", async () => {
    const h = harness({ answers: ["y"], programs: ["claude", "codex"] });
    await h.cli("login", "--server", SERVER);
    h.out.length = 0;
    const { code, output } = await h.cli("connect");
    expect(code).toBe(0);
    expect(output).toContain("OTEL_EXPORTER_OTLP_ENDPOINT");
    expect(output).toContain(`${SERVER}/api/otlp/v1/logs`);
    expect(output).not.toContain(TOKEN);
    expect(JSON.parse(read(claudeSettings()))).toMatchObject({
      env: { OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer ${TOKEN}` },
    });
    expect(read(codexConfig())).toContain(`Bearer ${TOKEN}`);
  });

  test("says what leaves the computer besides counts", async () => {
    const both = harness({ answers: ["n"], programs: ["claude", "codex"] });
    await signedIn(both);
    const { output } = await both.cli("connect");
    expect(output).toContain("such as your account email");
    expect(output).toContain(
      "Codex also sends the arguments of each tool call, such as commands",
    );
    expect(output).not.toContain("only counts are sent");
  });

  test("leaves Codex out of that when only Claude Code is connected", async () => {
    const h = harness({ answers: ["n"], programs: ["claude"] });
    await signedIn(h);
    const { output } = await h.cli("connect");
    expect(output).toContain("such as your account email");
    expect(output).not.toContain("Codex also sends");
  });

  test("backs up existing files before changing them", async () => {
    put(claudeSettings(), CLAUDE_BEFORE);
    put(codexConfig(), CODEX_BEFORE);
    const h = harness();
    await signedIn(h);
    await h.cli("connect", "--yes");
    const backups = readdirSync(join(home, ".prxmpt", "backups")).sort();
    expect(backups).toHaveLength(2);
    const contents = backups
      .map((b) => read(join(home, ".prxmpt", "backups", b)))
      .sort();
    expect(contents).toEqual([CLAUDE_BEFORE, CODEX_BEFORE].sort());
    expect(read(codexConfig()).startsWith(CODEX_BEFORE)).toBe(true);
  });

  test("running it again changes nothing and adds no duplicates", async () => {
    put(claudeSettings(), CLAUDE_BEFORE);
    put(codexConfig(), CODEX_BEFORE);
    const h = harness();
    await signedIn(h);
    await h.cli("connect", "--yes");
    const [claude, codex] = [read(claudeSettings()), read(codexConfig())];
    const { output } = await h.cli("connect", "--yes");
    expect(output).toContain("Claude Code is already connected");
    expect(output).toContain("Codex is already connected");
    expect([read(claudeSettings()), read(codexConfig())]).toEqual([
      claude,
      codex,
    ]);
    expect(readdirSync(join(home, ".prxmpt", "backups"))).toHaveLength(2);
  });

  test("declining the confirmation writes nothing", async () => {
    put(claudeSettings(), CLAUDE_BEFORE);
    const h = harness({ answers: ["n"] });
    await signedIn(h);
    await h.cli("connect");
    expect(read(claudeSettings())).toBe(CLAUDE_BEFORE);
  });

  test("another collector is left alone with --yes, and the conflict explained", async () => {
    const corp = `{"env": {"OTEL_EXPORTER_OTLP_ENDPOINT": "https://otel.corp.example"}}\n`;
    put(claudeSettings(), corp);
    const h = harness();
    await signedIn(h);
    const { output } = await h.cli("connect", "--yes");
    expect(read(claudeSettings())).toBe(corp);
    expect(output).toContain(
      "OTEL_EXPORTER_OTLP_ENDPOINT is https://otel.corp.example",
    );
    expect(output).toContain("Skipped Claude Code");
  });

  test("the user can choose to replace another collector, and get it back on disconnect", async () => {
    const corp = `{"env": {"OTEL_EXPORTER_OTLP_ENDPOINT": "https://otel.corp.example"}}\n`;
    put(claudeSettings(), corp);
    const h = harness({ answers: ["replace", "y", "y"] });
    await signedIn(h);
    await h.cli("connect");
    expect(read(claudeSettings())).toContain(`${SERVER}/api/otlp`);
    await h.cli("disconnect");
    expect(read(claudeSettings())).toBe(corp);
  });

  test("a tool that isn't installed is skipped", async () => {
    const h = harness({ programs: ["claude"] });
    await signedIn(h);
    const { output } = await h.cli("connect", "--yes");
    expect(output).toContain("Codex isn't installed");
    expect(existsSync(codexConfig())).toBe(false);
  });

  test("telemetry managed by an organization is left alone", async () => {
    put(
      join(home, "managed-settings.json"),
      `{"env": {"OTEL_EXPORTER_OTLP_ENDPOINT": "https://otel.corp.example"}}`,
    );
    const h = harness({ programs: ["claude"] });
    await signedIn(h);
    const { output } = await h.cli("connect", "--yes");
    expect(output).toContain("managed by your organization");
    expect(existsSync(claudeSettings())).toBe(false);
  });

  test("an OTel endpoint in the shell is pointed out", async () => {
    const h = harness({
      programs: ["claude"],
      env: { OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.corp.example" },
    });
    await signedIn(h);
    const { output } = await h.cli("connect", "--yes");
    expect(output).toContain(
      "OTEL_EXPORTER_OTLP_ENDPOINT is set in your shell",
    );
  });

  test("a malformed file is left alone", async () => {
    put(claudeSettings(), "{oops");
    const h = harness();
    await signedIn(h);
    const { output } = await h.cli("connect", "--yes");
    expect(read(claudeSettings())).toBe("{oops");
    expect(output).toContain("isn't valid JSON");
  });
});

describe("disconnect", () => {
  test("puts every file back exactly and revokes the token", async () => {
    put(claudeSettings(), CLAUDE_BEFORE);
    put(codexConfig(), CODEX_BEFORE);
    const h = harness();
    await signedIn(h);
    await h.cli("connect", "--yes");
    await h.cli("connect", "--yes");
    const { code } = await h.cli("disconnect", "--yes");
    expect(code).toBe(0);
    expect(read(claudeSettings())).toBe(CLAUDE_BEFORE);
    expect(read(codexConfig())).toBe(CODEX_BEFORE);
    expect(
      h.server.calls.some(
        (c) => c.method === "DELETE" && c.path === "/api/cli/token",
      ),
    ).toBe(true);
    expect(existsSync(join(home, ".prxmpt", "token"))).toBe(false);
    expect((await h.cli("status")).output).toContain(
      "Run npx @prxmpt/cli to set up.",
    );
  });

  test("deletes files that prxmpt created", async () => {
    mkdirSync(join(home, ".claude"));
    mkdirSync(join(home, ".codex"));
    const h = harness();
    await signedIn(h);
    await h.cli("connect", "--yes");
    await h.cli("disconnect", "--yes");
    expect(existsSync(claudeSettings())).toBe(false);
    expect(existsSync(codexConfig())).toBe(false);
  });

  test("keeps changes made between two connects", async () => {
    put(claudeSettings(), CLAUDE_BEFORE);
    put(codexConfig(), CODEX_BEFORE);
    const h = harness();
    await signedIn(h);
    await h.cli("connect", "--yes");

    // The user edits both files and drops one of prxmpt's settings, so the
    // next connect writes again.
    const settings = JSON.parse(read(claudeSettings())) as {
      env: Record<string, string>;
    };
    delete settings.env.OTEL_METRICS_EXPORTER;
    put(
      claudeSettings(),
      JSON.stringify({ ...settings, model: "sonnet" }, null, 2),
    );
    const codex = read(codexConfig()).replace("gpt-5-codex", "o5");
    put(
      codexConfig(),
      codex.replace(/\n# prxmpt:start[\s\S]*# prxmpt:end\n/, ""),
    );
    expect((await h.cli("connect", "--yes")).code).toBe(0);

    await h.cli("disconnect", "--yes");
    expect(JSON.parse(read(claudeSettings()))).toEqual({
      model: "sonnet",
      env: { DISABLE_AUTOUPDATER: "1" },
    });
    expect(read(codexConfig())).toBe(CODEX_BEFORE.replace("gpt-5-codex", "o5"));
  });

  test("keeps changes made to the files since connecting", async () => {
    put(claudeSettings(), CLAUDE_BEFORE);
    put(codexConfig(), CODEX_BEFORE);
    const h = harness();
    await signedIn(h);
    await h.cli("connect", "--yes");
    const settings = JSON.parse(read(claudeSettings())) as Record<
      string,
      unknown
    >;
    put(
      claudeSettings(),
      JSON.stringify({ ...settings, model: "sonnet" }, null, 2),
    );
    put(codexConfig(), read(codexConfig()).replace("gpt-5-codex", "o5"));

    await h.cli("disconnect", "--yes");
    expect(JSON.parse(read(claudeSettings()))).toEqual({
      model: "sonnet",
      env: { DISABLE_AUTOUPDATER: "1" },
    });
    expect(read(codexConfig())).toBe(CODEX_BEFORE.replace("gpt-5-codex", "o5"));
  });
});

function history() {
  const line = (o: unknown) => `${JSON.stringify(o)}\n`;
  put(
    join(home, ".claude", "projects", "p", "s1.jsonl"),
    line({
      type: "user",
      uuid: "u1",
      sessionId: "s1",
      timestamp: "2026-03-10T09:00:00.000Z",
      message: {
        role: "user",
        content: `${MARK} write the migration for the billing table`,
      },
    }),
  );
}

describe("backfill", () => {
  test("--dry-run prints exactly what would be sent, and sends nothing", async () => {
    history();
    const h = harness();
    await signedIn(h);
    const { code, output } = await h.cli("backfill", "--dry-run");
    expect(code).toBe(0);
    expect(h.server.calls.some((c) => c.path === "/api/cli/backfill")).toBe(
      false,
    );
    expect(output).toContain(`POST ${SERVER}/api/cli/backfill`);
    expect(output).toContain('"prompts_substantive": 1');
    expect(output).not.toContain(MARK);
  });

  test("uploads daily counts per tool, and nothing else", async () => {
    history();
    const h = harness();
    await signedIn(h);
    const { code, output } = await h.cli("backfill", "--yes");
    expect(code).toBe(0);
    const sent = h.server.calls.filter((c) => c.path === "/api/cli/backfill");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toMatchObject({
      source: "claude_code",
      days: [{ date: "2026-03-10" }],
    });
    expect(JSON.stringify(sent)).not.toContain(MARK);
    expect(output).toContain("Claude Code: 1 day uploaded");
  });

  test("with no history there is nothing to send", async () => {
    const h = harness();
    await signedIn(h);
    const { output } = await h.cli("backfill", "--yes");
    expect(output).toContain("No local history found");
  });
});

describe("status", () => {
  test("shows the profile, what's connected, the last event and today's counts", async () => {
    mkdirSync(join(home, ".claude"));
    const h = harness();
    await signedIn(h);
    await h.cli("connect", "--yes");
    h.out.length = 0;
    const { output } = await h.cli("status");
    expect(output).toContain("Signed in as @ana");
    expect(output).toContain(`${SERVER}/ana`);
    expect(output).toContain("Claude Code: connected");
    expect(output).toContain("last event 3 minutes ago");
    expect(output).toContain(
      "12 prompts, 95.5 agent minutes, 3 sessions, 140 tool calls",
    );
  });
});

test("every command a message suggests works without installing prxmpt", () => {
  for (const file of ["commands.ts", "api.ts"]) {
    const source = read(join(import.meta.dirname, file));
    expect(source).not.toMatch(/[Rr]un prxmpt /);
  }
});

describe("status for a Codex config from prxmpt 0.1.0", () => {
  const setUp = async () => {
    put(codexConfig(), CODEX_BEFORE);
    const h = harness();
    await signedIn(h);
    await h.cli("connect", "--yes");
    put(
      codexConfig(),
      read(codexConfig()).replace(/^(tool_result|log_sse_deltas) = .*\n/gm, ""),
    );
    h.out.length = 0;
    return h;
  };

  test("it's connected, with a hint to connect again", async () => {
    const h = await setUp();
    const { output } = await h.cli("status");
    expect(output).toContain("Codex: connected");
    expect(output).not.toContain("config changed");
    expect(output).toContain(
      "Run npx @prxmpt/cli connect to stop Codex sending command output.",
    );
  });

  test("after connecting again the hint is gone, and disconnect restores the file", async () => {
    const h = await setUp();
    await h.cli("connect", "--yes");
    h.out.length = 0;
    expect((await h.cli("status")).output).not.toContain("command output");
    await h.cli("disconnect", "--yes");
    expect(read(codexConfig())).toBe(CODEX_BEFORE);
  });
});

describe("prxmpt with no command", () => {
  test("logs in, connects and backfills in one go", async () => {
    mkdirSync(join(home, ".claude"));
    history();
    const h = harness();
    const { code, output } = await h.cli("--server", SERVER, "--yes");
    expect(code).toBe(0);
    expect(output).toContain("Signed in as @ana");
    expect(existsSync(claudeSettings())).toBe(true);
    expect(output).toContain("Claude Code: 1 day uploaded");
    expect(output).not.toContain(TOKEN);
  });

  test("skips the login when already signed in", async () => {
    const h = harness();
    await signedIn(h);
    const before = h.server.calls.length;
    await h.cli("--yes");
    expect(
      h.server.calls
        .slice(before)
        .some((c) => c.path === "/api/cli/device/code"),
    ).toBe(false);
  });
});

test("--help lists the commands", async () => {
  const { code, output } = await harness().cli("--help");
  expect(code).toBe(0);
  expect(output).toContain("Usage: npx @prxmpt/cli [command] [options]");
  for (const command of [
    "login",
    "connect",
    "backfill",
    "status",
    "disconnect",
  ]) {
    expect(output).toContain(command);
  }
});
