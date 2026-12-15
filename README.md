# prxmpt

prxmpt draws a year of your AI coding-agent use as one track: your prompts above the line, your agents' active minutes below it, and your streak underneath. Claude Code sends its OpenTelemetry logs and metrics here with a per-user token. The server keeps per-day counts and shows them on a public profile at `/<handle>` and as a badge for your GitHub README.

Activity is self-reported: anyone with a token can send numbers. The profile and the badge say so.

## What is stored

Per day and per source: prompt counts (split at 40 characters), agent sessions, active minutes, tool calls, input and output tokens, and request counts per model name. Nothing else.

Prompt text, responses, tool inputs, commands and file contents are never stored, even when a client sends them. The receiver reads a fixed list of attributes and drops the rest, and the app's own logs and traces never record request bodies or event attributes. Both are covered by tests (`src/server/ingest/no-leak.int.test.ts`).

## Scoring

Each day's points are the weighted sum of its counts across sources. The score is `log2(1 + points)`. A day with fewer than 3 points is level 0; above that, levels 1 to 4 are quartiles of your own active days over the last year. Short prompts count a quarter of a substantive one, so a day of "hi" scores below one real agent session.

| Signal                              | Weight | Daily cap |
| ----------------------------------- | ------ | --------- |
| Substantive prompt (40+ characters) | 1.0    | none      |
| Short prompt                        | 0.25   | none      |
| Agent session                       | 3.0    | none      |
| Active minute                       | 0.2    | 480       |
| Tool call                           | 0.02   | 500       |

Every weight, cap and threshold is in `src/server/scoring/config.ts`. Caps apply when scoring; stored counts stay raw.

## Connect Claude Code and Codex

1. Sign in with GitHub, choose a handle and time zone.
2. Run this in a terminal:

   ```sh
   npx prxmpt
   ```

   It shows a code and opens `/device` in your browser, where you approve it. It then adds the OpenTelemetry export settings to `~/.claude/settings.json` and `~/.codex/config.toml` (showing the change and asking first), and uploads daily counts from your local history. `cli/README.md` lists every command and exactly what it changes on your computer.

3. Start a new Claude Code session. Logs export within seconds and metrics every minute, and the source shows up in Settings once the first batch lands.

To set it up by hand instead, create a token in Settings (it is shown once) and put these in your shell profile or the `env` block of `~/.claude/settings.json`:

```sh
export CLAUDE_CODE_ENABLE_TELEMETRY="1"
export OTEL_LOGS_EXPORTER="otlp"
export OTEL_METRICS_EXPORTER="otlp"
export OTEL_EXPORTER_OTLP_PROTOCOL="http/json"
export OTEL_EXPORTER_OTLP_ENDPOINT="https://your-site.example/api/otlp"
export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer prxmpt_..."
export OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE="delta"
```

The receiver reads JSON only, so the protocol line is required (Claude Code defaults to protobuf). Prompt logging (`OTEL_LOG_USER_PROMPTS`) stays off; the server would drop the text anyway.

The receiver maps Claude Code's events only so far. `prxmpt connect` sets up Codex's exporter too, and backfill uploads Codex history, but live Codex events are not counted yet (see PLAN.md, "Next steps").

Events are bucketed into days by their own timestamp in your profile's time zone. Events more than a year old or more than a day in the future are rejected. Each token may send 300 requests a minute.

### README badge

Settings has a ready-made snippet. It uses a `<picture>` element so GitHub's dark theme gets the dark badge:

```html
<a href="https://your-site.example/your-handle">
  <picture>
    <source
      media="(prefers-color-scheme: dark)"
      srcset="https://your-site.example/badge/your-handle.svg?theme=dark"
    />
    <img
      alt="prxmpt activity for @your-handle (self-reported)"
      src="https://your-site.example/badge/your-handle.svg"
    />
  </picture>
</a>
```

A private profile returns 404 for both the page and the badge.

## Local setup

Requirements: Node 22, pnpm 10, Docker.

```sh
pnpm install
cp .env.example .env
pnpm db:up        # Postgres 17 on localhost:55432
pnpm db:migrate
pnpm db:seed       # optional: four demo profiles
pnpm dev          # http://localhost:3000
```

`pnpm db:seed` creates `/demo-agents` (heavy agent use), `/demo-chat` (light chat use), `/demo-bursts` (bursts and long gaps) and `/demo-new` (two days old). Running it again replaces them with a year ending today.

Fill in `.env`:

- `AUTH_SECRET`: run `npx auth secret`.
- `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`: create an OAuth app at https://github.com/settings/developers with the callback URL `http://localhost:3000/api/auth/callback/github`.
- `DATABASE_URL`: the default points at the Docker database.

### Try the CLI locally

The CLI's default server is `http://localhost:3000`. To run the whole flow without touching your real Claude Code or Codex settings, give it an empty home directory:

```sh
pnpm cli:build
export TMP_HOME="$(mktemp -d)"
env -u CLAUDE_CONFIG_DIR -u CODEX_HOME HOME="$TMP_HOME" PRXMPT_TOKEN_STORE=file \
  node cli/dist/prxmpt.mjs
```

Approving the code needs a signed-in browser, so set up the GitHub OAuth app above first. With `HOME` pointed at the temp directory, it writes `.claude/settings.json`, `.codex/config.toml` and `.prxmpt/` there, and `PRXMPT_TOKEN_STORE=file` keeps the token out of your keychain. To give backfill something to read, copy a few transcripts into `$TMP_HOME/.claude/projects/`. `pnpm cli <command>` runs the source without building. `e2e/cli.spec.ts` runs the same flow against the e2e server.

## Tests

```sh
pnpm test:unit    # pure functions
pnpm test:components # React components in jsdom
pnpm test:int     # against the prxmpt_test database (reset on each run)
pnpm test:cli     # the CLI, with a fake server and a temporary home directory
pnpm test:e2e     # Playwright; builds the app and serves it on :3100 against prxmpt_e2e, with axe checks and visual snapshots
pnpm verify       # typecheck, lint, format check, all Vitest suites, production build
```

Integration and e2e tests need `pnpm db:up` first. The first e2e run needs `pnpm exec playwright install chromium`.

Ingest and scoring tests use the real database, no mocks. `tests/fixtures/claude-code-2.1.332.json` is a sanitized capture of real Claude Code batches.

## Deploy to Vercel

1. Create a hosted Postgres database (Neon, Supabase, or any provider with a standard connection string).
2. Import the repository in Vercel and set these environment variables:
   - `DATABASE_URL`
   - `AUTH_SECRET`
   - `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`, from a second GitHub OAuth app whose callback URL is `https://<your-domain>/api/auth/callback/github`
3. Deploy. The `vercel-build` script runs `drizzle-kit migrate` before `next build`, so migrations apply on every deploy. `DATABASE_URL` has to be available to the build for that.

The app's own traces go through `@vercel/otel` (`src/instrumentation.ts`). To ship them somewhere, add a Vercel OpenTelemetry integration or set the standard `OTEL_EXPORTER_OTLP_*` variables on the project. Spans never carry request bodies, inputs or error messages.

## Project docs

- `PLAN.md`: decisions, privacy and validation rules, the device flow and backfill, milestones, and what comes after v1.
- `cli/README.md`: the `prxmpt` package.
- `CLAUDE.md`: commands, layout and conventions for working in the code.
