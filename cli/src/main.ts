import { parseArgs } from "node:util";

import { ApiError } from "./api";
import {
  backfill,
  connect,
  disconnect,
  login,
  setup,
  status,
  type Options,
} from "./commands";
import { NPX_COMMAND } from "../../src/lib/cli-constants";
import type { Context } from "./context";

const VERSION = "0.1.0";

const HELP = `prxmpt: connect Claude Code and Codex to your prxmpt profile

Usage: ${NPX_COMMAND} [command] [options]

With no command, prxmpt signs in, connects, then uploads your history.

Commands
  login        Sign in through the browser and save a token for this computer
  connect      Point Claude Code and Codex's OpenTelemetry export at prxmpt
  backfill     Upload daily counts from local history (never prompt text)
  status       Show what's connected, the last event and today's counts
  disconnect   Undo connect, restore the original files and revoke the token

Options
  --server <url>   The prxmpt server (or set PRXMPT_SERVER)
  -y, --yes        Make changes without asking first
  --dry-run        backfill: print exactly what would be sent, and send nothing
  --replace        connect: replace another OTel collector instead of skipping it
  --no-browser     login: print the address instead of opening a browser
  -h, --help       Show this help
  -v, --version    Show the version`;

const COMMANDS = { login, connect, backfill, status, disconnect } as const;

export async function main(argv: string[], ctx: Context): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        server: { type: "string" },
        yes: { type: "boolean", short: "y", default: false },
        "dry-run": { type: "boolean", default: false },
        replace: { type: "boolean", default: false },
        "no-browser": { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (e) {
    ctx.print(`${(e as Error).message}\n\n${HELP}`);
    return 1;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    ctx.print(HELP);
    return 0;
  }
  if (values.version) {
    ctx.print(VERSION);
    return 0;
  }

  const [name, ...rest] = positionals;
  const command =
    name === undefined ? setup : COMMANDS[name as keyof typeof COMMANDS];
  if (!command || rest.length > 0) {
    ctx.print(`Unknown command: ${positionals.join(" ")}\n\n${HELP}`);
    return 1;
  }
  const options: Options = {
    server: values.server,
    yes: values.yes,
    dryRun: values["dry-run"],
    replace: values.replace,
    browser: !values["no-browser"] && !ctx.env.PRXMPT_NO_BROWSER,
  };
  try {
    return await command(ctx, options);
  } catch (e) {
    if (e instanceof ApiError) {
      ctx.print(e.message);
      return 1;
    }
    throw e;
  }
}
