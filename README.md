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

## Connect Claude Code

1. Sign in with GitHub, choose a handle and time zone.
2. In Settings, create a token. It is shown once.
3. Copy the snippet from Settings into your shell profile, or into the `env` block of `~/.claude/settings.json`. It looks like this:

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

4. Start a new Claude Code session. Logs export within seconds and metrics every minute, and the source shows up in Settings once the first batch lands.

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

To send real data to your local server, point Claude Code's `OTEL_EXPORTER_OTLP_ENDPOINT` at `http://localhost:3000/api/otlp`.

## Tests

```sh
pnpm test:unit    # pure functions
pnpm test:components # React components in jsdom
pnpm test:int     # against the prxmpt_test database (reset on each run)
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

- `PLAN.md`: decisions, privacy and validation rules, milestones, and what comes after v1.
- `CLAUDE.md`: commands, layout and conventions for working in the code.
