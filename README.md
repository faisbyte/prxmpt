# prxmpt

[![CI](https://github.com/faisbyte/prxmpt/actions/workflows/ci.yml/badge.svg)](https://github.com/faisbyte/prxmpt/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A public profile for your AI coding-agent activity. prxmpt draws a year of use along one line, a bar for each day: your prompts on one side, your agents' active minutes on the other, and your streak on the line itself. Each profile lives at `/<handle>` and comes with a badge for your GitHub README.

Activity is self-reported: it comes from your own tools, and anyone with a token can send numbers. Profiles and badges say so.

The hosted site is [prxmpt.xyz](https://prxmpt.xyz).

## How it works

1. **Sign in with GitHub** and choose a handle and time zone. GitHub is used for sign-in only; prxmpt doesn't read your repositories.
2. **Run `npx @prxmpt/cli`** on your computer. It points your coding agent's OpenTelemetry export at prxmpt and uploads daily counts from your local history.
3. **Use your tools as usual.** New activity arrives within about a minute and appears on your profile.

The server keeps per-day counts only. Prompt text, responses, tool inputs, commands and file contents are never stored, even when a client sends them.

## Supported tools

| Tool        | Live activity | History backfill |
| ----------- | ------------- | ---------------- |
| Claude Code | Yes           | Yes              |
| Codex       | Yes           | Yes              |

Codex covers the CLI and the editor extension, which share one configuration. It doesn't report active minutes, so prxmpt estimates them from the time between a session's events, counting at most 5 minutes per gap.

## Connect your tools

```sh
npx @prxmpt/cli
```

This signs you in through your browser, connects Claude Code and Codex, then uploads your history. Before changing any file it shows the exact change, asks for confirmation and makes a backup. It leaves an existing OpenTelemetry setup, such as an employer's collector, alone unless you choose to replace it. Prompt logging is never turned on.

Each step is also its own command, such as `npx @prxmpt/cli status`: `login`, `connect`, `backfill`, `status` and `disconnect`. [`cli/README.md`](cli/README.md) lists every option and exactly what changes on your computer. `npx @prxmpt/cli backfill --dry-run` prints the exact upload without sending it.

<details>
<summary>Manual setup for Claude Code</summary>

Create a token in Settings (it is shown once), then add these to your shell profile or to the `env` block of `~/.claude/settings.json`:

```sh
export CLAUDE_CODE_ENABLE_TELEMETRY="1"
export OTEL_LOGS_EXPORTER="otlp"
export OTEL_METRICS_EXPORTER="otlp"
export OTEL_EXPORTER_OTLP_PROTOCOL="http/json"
export OTEL_EXPORTER_OTLP_ENDPOINT="https://prxmpt.xyz/api/otlp"
export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer prxmpt_..."
export OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE="delta"
```

The receiver accepts JSON only, so the protocol line is required (Claude Code defaults to protobuf). Start a new Claude Code session afterwards.

</details>

## README badge

Settings has a ready-made snippet. It uses a `<picture>` element so GitHub's dark theme gets the dark badge:

```html
<a href="https://prxmpt.xyz/your-handle">
  <picture>
    <source
      media="(prefers-color-scheme: dark)"
      srcset="https://prxmpt.xyz/badge/your-handle.svg?theme=dark"
    />
    <img
      alt="prxmpt activity for @your-handle (self-reported)"
      src="https://prxmpt.xyz/badge/your-handle.svg"
    />
  </picture>
</a>
```

Profiles are public by default. A private profile returns 404 for both the page and the badge.

## Privacy

Per day and per source, prxmpt stores prompt counts (split at 40 characters), agent sessions, active minutes, tool calls, input and output tokens, and request counts per model name. It also keeps hashes of event ids, so a resent batch counts once, and the last active time of each recent Codex session, to work out active minutes.

- The receiver reads a fixed list of attributes and drops everything else before anything reaches the database.
- History backfill runs on your computer and uploads daily counts only; the server refuses any other field.
- The exporters send more than counts. Both tools include your account email and tool names, and Codex includes each tool call's arguments, such as commands, with no setting to leave them out. The receiver drops these in memory. To keep them on your computer, use only `npx @prxmpt/cli backfill`.
- The app's own logs and traces never record request bodies, event attributes or error messages.

Integration tests send marker strings through ingest and backfill, including their error paths, and check that they never reach the database, traces or logs.

## Scoring

Each day's points are the weighted sum of its counts across sources, and the day's score is `log2(1 + points)`. A day under 3 points is level 0; above that, levels 1 to 4 are quartiles of your own active days over the last year.

| Signal                              | Weight | Daily cap |
| ----------------------------------- | ------ | --------- |
| Substantive prompt (40+ characters) | 1.0    | none      |
| Short prompt                        | 0.25   | none      |
| Agent session                       | 3.0    | none      |
| Active minute                       | 0.2    | 480       |
| Tool call                           | 0.02   | 500       |

Every weight, cap and threshold is in [`src/server/scoring/config.ts`](src/server/scoring/config.ts). Caps apply when scoring; stored counts stay raw.

Events are bucketed into days by their own timestamp in your profile's time zone. Events more than a year old or more than a day in the future are rejected.

## Self-hosting

prxmpt runs on Vercel with any hosted Postgres.

1. Create a Postgres database (Neon, Supabase or any provider with a standard connection string).
2. Create a GitHub OAuth app with the callback URL `https://<your-domain>/api/auth/callback/github`.
3. Import the repository in Vercel and set these environment variables:

   | Variable             | Value                                           |
   | -------------------- | ----------------------------------------------- |
   | `DATABASE_URL`       | The Postgres connection string                  |
   | `AUTH_SECRET`        | A random secret, e.g. `openssl rand -base64 33` |
   | `AUTH_GITHUB_ID`     | The OAuth app's client ID                       |
   | `AUTH_GITHUB_SECRET` | The OAuth app's client secret                   |

4. Deploy. The `vercel-build` script applies database migrations before building, so `DATABASE_URL` must be available at build time.

The CLI talks to `https://prxmpt.xyz` unless told otherwise. Point it at your deployment with `npx @prxmpt/cli --server https://<your-domain>` (or `PRXMPT_SERVER`); it remembers the server after you sign in. The app's own traces go through `@vercel/otel`; to export them, add a Vercel OpenTelemetry integration or set the standard `OTEL_EXPORTER_OTLP_*` variables.

## Development

Requirements: Node 22, pnpm 10 and Docker.

```sh
pnpm install
cp .env.example .env
pnpm db:up          # Postgres 17 on localhost:55432
pnpm db:migrate
pnpm db:seed        # optional: four demo profiles
pnpm dev            # http://localhost:3000
```

Fill in `.env` with a secret from `npx auth secret` and a GitHub OAuth app whose callback URL is `http://localhost:3000/api/auth/callback/github`. `pnpm db:seed` creates `/demo-agents`, `/demo-chat`, `/demo-bursts` and `/demo-new`.

To try the CLI against your local server without touching your real Claude Code or Codex settings, give it an empty home directory:

```sh
pnpm cli:build
export TMP_HOME="$(mktemp -d)"
env -u CLAUDE_CONFIG_DIR -u CODEX_HOME HOME="$TMP_HOME" PRXMPT_TOKEN_STORE=file \
  node cli/dist/prxmpt.mjs --server http://localhost:3000
```

Run the checks with `pnpm verify` (typecheck, lint, format, unit, component, integration and CLI tests, and a production build) and `pnpm test:e2e` (Playwright, with accessibility and visual checks). [CONTRIBUTING.md](CONTRIBUTING.md) covers every command, the code layout and the project's rules.

## Documentation

- [`PLAN.md`](PLAN.md): architecture decisions, privacy and validation rules, the device flow, backfill reconciliation and the roadmap.
- [`DESIGN.md`](DESIGN.md): the visual design.
- [`cli/README.md`](cli/README.md): the `prxmpt` CLI.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): working on the code.

## License

[MIT](LICENSE)
