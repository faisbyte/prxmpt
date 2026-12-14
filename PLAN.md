# Plan

prxmpt is a public profile with a year-long Track of how much someone uses AI chatbots and coding agents (prompts above the line, agent minutes below; see DESIGN.md), plus an SVG badge for a GitHub README. Activity is self-reported: it arrives from the user's own OpenTelemetry exporter.

## Decisions

The product was called AI-usage until 2026-12-14. Tokens issued before the rename start with `aiu_`.

| Area          | Choice                                                                | Why                                                                                                                          |
| ------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Framework     | Next.js App Router, TypeScript strict, tRPC, Tailwind                 | T3 stack, as asked                                                                                                           |
| ORM           | Drizzle                                                               | Plain SQL shapes; `INSERT ... ON CONFLICT` upserts are first-class, which ingest leans on                                    |
| DB            | PostgreSQL 16 (Docker locally, Neon or any hosted Postgres on Vercel) |                                                                                                                              |
| Auth          | Auth.js v5, GitHub provider, database sessions                        | Database sessions let Playwright sign in by inserting a session row, so there is no test-only login route in production code |
| Tests         | Vitest (unit + integration against Docker Postgres), Playwright (e2e) | No mocked DB for ingest or scoring                                                                                           |
| Ingest format | OTLP/HTTP `http/json`                                                 | Protobuf is the Claude Code default, so the setup snippet sets `http/json`. Protobuf returns 415 with a hint.                |

### Privacy

The OTLP parser reads a fixed allowlist of attributes (event name, timestamp, sequence, session id, `prompt_length`, token counts, model name, metric values). Everything else, including `prompt`, `prompt_text`, `response`, `tool_input`, `tool_parameters` and `error`, is dropped before anything touches the database. An integration test posts a payload full of marker strings and then scans every row of every table for them.

What is stored per user: daily counts per source, a model-name tally per day, daily scores, and a dedupe table of SHA-256 event keys. The keys are hashes of (session id, sequence, timestamp, event name), with no content.

### Idempotency

Each log record and metric data point gets an event key:

- Logs: `session.id`, `event.sequence`, `event.timestamp`, `event.name`. The docs say sequence resets per process, so it is never used alone.
- Metrics (delta temporality): metric name, sorted data point attributes, `startTimeUnixNano`, `timeUnixNano`.

Ingest inserts keys with `ON CONFLICT DO NOTHING` and only counts the rows that were actually inserted, in the same transaction as the daily counter upsert. A replayed batch changes nothing.

Cumulative metrics are ignored in v1. The setup snippet sets delta (the Claude Code default).

### Validation and limits

- Every count must be a finite, non-negative integer (active seconds may be fractional). Claude Code sends some numbers as strings, such as `prompt_length: "70"`; those are accepted. An event with an invalid value is rejected whole.
- Events more than 24 hours in the future or older than 365 days are rejected.
- Rejected records don't fail the batch: the response is 200 with OTLP `partialSuccess` (`rejectedLogRecords` or `rejectedDataPoints`) and a message.
- Each field has a per-source, per-day ceiling (`DAILY_LIMITS` in the scoring config). Stored totals are `greatest(old, least(old + new, limit))`, so ingest can never lower a total.
- Bodies over 5 MiB are refused with 413, checked while streaming and again after gzip decompression.
- Each token may make 300 requests a minute across both routes, counted in Postgres so the limit holds across serverless instances. Over the limit: 429 with `Retry-After`, which OTLP exporters honour.
- Model names that aren't plausible model ids (control characters, over 128 characters) are dropped; the request still counts.

### The app's own telemetry

`src/instrumentation.ts` registers OpenTelemetry through `@vercel/otel`. Ingest runs inside an `otlp.ingest` span whose attributes are set by hand: signal, status, body size and counts. Spans never get request bodies, event attributes or error messages, and `recordException` is not used, because error messages can quote the payload (`JSON.parse`) or bound query parameters (Drizzle). Unexpected errors return a bare 500 and are logged by error name only. Every tRPC call gets a `trpc <path>` span from a middleware on the base procedure, with the path, the type and, on failure, the tRPC code; the HTTP handler logs only internal errors, by path and codes. A test sends prompt text through the success path and three error paths and checks the database, captured spans and console output.

### Day boundaries

`local_date` comes from the event timestamp in the user's profile timezone at ingest time. Changing timezone affects new events only, because per-event timestamps are not kept.

### Signals from Claude Code telemetry

| Signal                              | Source                                                                |
| ----------------------------------- | --------------------------------------------------------------------- |
| prompts_substantive / prompts_short | `user_prompt` event, `prompt_length` >= 40 or < 40                    |
| agent_sessions                      | `claude_code.session.count` metric                                    |
| agent_active_min                    | `claude_code.active_time.total` metric (seconds, `user` + `cli`) / 60 |
| tool_calls                          | `tool_result` events                                                  |
| tokens_in / tokens_out              | `api_request` event `input_tokens` / `output_tokens`                  |
| models                              | `api_request` event `model`, counted per day                          |

Caps (480 active minutes, 500 tool calls) are applied when scoring, so raw counts stay accurate. They apply to the day's total across sources, so two agents running side by side can't double the active-time credit.

### Levels

Levels 1–4 use percentile rank within the user's active days of the last 365: `level = ceil(4 × rank / n)`, where `rank` counts active-day scores at or below the day's score. Ties take the higher level, so a new user's first good day is level 4 instead of the faintest green. `user_stats.level_cutoffs` stores the upper score bound of levels 1–3 (null when a level is empty). All knobs are in `src/server/scoring/config.ts`.

`user_stats` stores `last_active_date` with the streak, so a page read days later shows 0 once a full day has passed without activity.

## Milestones

Each milestone is one branch, built test-first, merged with a squash once tests, typecheck, lint and a production build pass.

1. **chore/plan**: this file and the Claude Code attribution setting.
2. **chore/scaffold**: T3 app (Next.js, tRPC, Drizzle, Auth.js GitHub, Tailwind), Docker Compose Postgres, Vitest and Playwright wired up, a `verify` script, CI that only runs checks, CLAUDE.md.
3. **feat/scoring**: scoring config module; pure functions for points, score, level cutoffs, streaks.
4. **feat/schema**: Drizzle schema for users, sources, api_tokens, daily_activity, daily_scores, user_stats, ingest_keys. Recompute job against real Postgres.
5. **feat/onboarding**: handle and timezone selection after GitHub sign-in.
6. **feat/api-tokens**: create (shown once), list, revoke. Hash-only storage.
7. **feat/otlp-ingest**: `/api/otlp/v1/logs` and `/api/otlp/v1/metrics`, bearer auth, allowlist parser, dedupe, daily rollup, score recompute. Privacy test.
8. **feat/profile**: `/[handle]` with the 365-day heatmap, per-source hover breakdown, streaks, self-reported note.
9. **feat/badge**: `/badge/[handle].svg`.
10. **feat/settings**: connection instructions with copy-paste env vars, source list with delete.
11. **feat/observability**: OpenTelemetry traces for tRPC procedures (ingest routes are traced since milestone 7).
12. **docs/readme**: local setup, tests, deployment, connecting Claude Code.
13. **feat/redesign**: the Track replaces the heatmap on the profile, badge and a new share image; every page restyled; sign-in, privacy and split settings pages; demo personas and `pnpm db:seed`; component tests, axe checks and visual snapshots.

## Next steps (out of scope for v1)

- Backfill CLI, published as the `prxmpt` package with a `prxmpt` bin, that reads local session logs (`~/.claude/projects/**/*.jsonl`, Codex session files) for history from before OTel was connected. It would send the same per-day counts through the ingest API.
- Importers for ChatGPT and Claude.ai data exports.
- Codex CLI and Gemini CLI event mappings. The receiver is source-agnostic; each tool needs its own attribute allowlist, checked against its docs.
- OTLP protobuf (`http/protobuf`) so users don't need to override the protocol.
- Cumulative-temporality metrics.
- Pruning `ingest_keys` rows older than the 365-day ingest window (older events are rejected anyway, so their keys are no longer needed).
- Leaderboards by absolute `score`.
- Time of day on the Track. It needs hour buckets in `daily_activity` (24 counts per day would do, still count-only), which is an ingest and storage change.
