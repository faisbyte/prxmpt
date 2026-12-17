# Plan

prxmpt is a public profile that draws a year of how much someone uses AI chatbots and coding agents along one line (prompts on one side, agent minutes on the other; see DESIGN.md), plus an SVG badge for a GitHub README. Activity is self-reported: it arrives from the user's own OpenTelemetry exporter.

## Decisions

| Area          | Choice                                                                | Why                                                                                                                          |
| ------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Framework     | Next.js App Router, TypeScript strict, tRPC, Tailwind                 | One typed codebase: tRPC shares types between server and client                                                              |
| ORM           | Drizzle                                                               | Plain SQL shapes; `INSERT ... ON CONFLICT` upserts are first-class, which ingest leans on                                    |
| DB            | PostgreSQL 17 (Docker locally, Neon or any hosted Postgres on Vercel) |                                                                                                                              |
| Auth          | Auth.js v5, GitHub provider, database sessions                        | Database sessions let Playwright sign in by inserting a session row, so there is no test-only login route in production code |
| Tests         | Vitest (unit + integration against Docker Postgres), Playwright (e2e) | No mocked DB for ingest or scoring                                                                                           |
| Ingest format | OTLP/HTTP `http/json`                                                 | Protobuf is the Claude Code default, so the setup snippet sets `http/json`. Protobuf returns 415 with a hint.                |

### Privacy

The OTLP parser reads a fixed allowlist of attributes (event name and kind, timestamp, sequence, session, conversation and call ids, `prompt_length`, token counts, model name, metric values). Everything else, including `prompt`, `prompt_text`, `response`, `tool_input`, `tool_parameters`, `error`, and Codex's `arguments` and `output`, is dropped before anything touches the database. An integration test posts a payload full of marker strings and then scans every row of every table for them.

What is stored per user: daily counts per source, a model-name tally per day, daily scores, and a dedupe table of SHA-256 event keys. The keys are hashes of (session id, sequence or call id, timestamp, event name), with no content. For Codex, `ingest_sessions` also keeps the last event time of each session, under a hash of its id, until it has been idle for 30 days.

### Idempotency

Each log record and metric data point gets an event key:

- Logs: `session.id`, `event.sequence`, `event.timestamp`, `event.name`. The docs say sequence resets per process, so it is never used alone.
- Codex logs: `conversation.id`, `call_id`, `event.timestamp`, `event.name`. Codex has no sequence number; the call id keeps apart tool calls that finish in the same millisecond.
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

### Signals from Codex telemetry

Checked against Codex 0.178.0: its source, and the recorded output in `tests/fixtures/codex-0.178.0.json`. Only logs are read. Codex exports under the name of whatever started it (`codex_cli_rs`, `codex_exec`, `codex-app-server`, an SDK client's own), so it is recognised by its instrumentation scope, `codex_otel`.

| Signal                              | Source                                                                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| prompts_substantive / prompts_short | `codex.user_prompt`, `prompt_length` >= 40 or < 40                                                                                        |
| tool_calls                          | `codex.tool_result`                                                                                                                       |
| tokens_in / tokens_out              | `codex.sse_event` of kind `response.completed` with token counts; input minus cached input                                                |
| models                              | the same event's `model`                                                                                                                  |
| agent_sessions                      | a conversation's first counted event. `codex.conversation_starts` is not used: it also fires for unused threads and again on every resume |
| agent_active_min                    | gaps between a conversation's counted events, each capped at 5 minutes                                                                    |

`response.completed` is logged twice per response, and only the event with `input_token_count` counts.

Codex has no active-time signal in its logs, so `session-time.ts` uses the rule backfill uses, which keeps live and backfilled days comparable. `ingest_sessions` holds each conversation's last event time, so the clock carries on across batches. Batches for one source are serialised by the lock its `sources` upsert takes. A conversation picked up after 30 idle days counts as a new session.

A conversation that was backfilled and then carries on live counts once more as a session on the first live day.

### The CLI and the device flow

`npx @prxmpt/cli` (the `cli/` package, published to npm as `@prxmpt/cli` because npm refuses the bare name `prxmpt` as too close to `prompt`) runs login, connect and backfill in one go. Each step is also its own command, next to `status` and `disconnect`.

Login follows the OAuth device authorization grant (RFC 8628). `POST /api/cli/device/code` returns a device code and an 8-letter user code (consonants only, shown as `XXXX-XXXX`) that expire after 10 minutes. The user opens `/device`, signs in, checks the code and the device name, and approves or denies. The CLI polls `POST /api/cli/device/token` every 5 seconds and gets `authorization_pending`, `access_denied`, `expired_token` or `invalid_grant` until it is approved. The device code is stored only as a SHA-256 hash. Exchanging it moves the row from `approved` to `used` in the same transaction that creates the API token, so a code yields one token even under concurrent polls. The token is an ordinary API token named after the device ("prxmpt CLI on <hostname>"), listed on the tokens page and revocable there or with `prxmpt disconnect` (`DELETE /api/cli/token`).

The CLI stores the token in the macOS keychain or the Secret Service (`secret-tool`) on Linux, passing it on stdin so it never appears in a process list, and otherwise in `~/.prxmpt/token` with mode 0600. It never prints it.

`connect` merges the OTel exporter settings into `~/.claude/settings.json` (the `env` block) and `~/.codex/config.toml` (`[otel]` `exporter`, `tool_result = { max_bytes = 0 }` and `log_sse_deltas = false`, the last two only if the user hasn't set them, between `# prxmpt:start` and `# prxmpt:end` markers). It shows the change and asks first (`--yes` skips the question), backs each file up to `~/.prxmpt/backups/`, and records what it wrote in `~/.prxmpt/config.json`. An endpoint, headers or exporter that point somewhere else are left alone: the CLI explains the conflict and asks, and `--replace` takes them over. Managed settings that fix the destination skip the tool. Prompt logging (`OTEL_LOG_USER_PROMPTS`, Codex `log_user_prompt`) is never turned on. `disconnect` restores the backup byte for byte when the file is exactly as prxmpt left it, and otherwise undoes only prxmpt's own keys or marked block.

### Backfill

`prxmpt backfill` reads `~/.claude/projects/**/*.jsonl` and Codex's `sessions/` and `archived_sessions/` on the user's machine and works out the same daily signals there. Only per-day counts and model names are uploaded to `POST /api/cli/backfill`; a strict schema refuses any other field. `--dry-run` prints the exact body instead.

| Signal                              | Claude Code transcript                                                                         | Codex rollout                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| prompts_substantive / prompts_short | `user` lines the user typed (not meta, sidechain, summaries or command output), by text length | `user_message` events                                   |
| tool_calls                          | `tool_result` blocks                                                                           | `function_call`, `custom_tool_call`, `local_shell_call` |
| tokens_in / tokens_out              | `usage.input_tokens` / `output_tokens`, once per response id                                   | `token_count` (input minus cached input) / output       |
| models                              | the response's `model`, per response                                                           | the turn's `model`, per `token_count`                   |
| agent_sessions                      | a session counts once, on its first day                                                        | same                                                    |
| agent_active_min                    | gaps between a session's events, each capped at 5 minutes                                      | same                                                    |

Active minutes are an estimate: transcripts have no active-time metric, so idle gaps over 5 minutes count as 5.

Reconciling with OTel: `daily_activity.from_otel` marks a row that live telemetry has counted into. OTel ingest always adds to a row and sets the flag. A backfilled row is written with the flag off and replaces its own earlier numbers on the next backfill, so uploads are idempotent. A row with the flag on is never touched by backfill and is reported back as skipped, so no day is counted from both. Two edges remain: a day where OTel started partway through keeps only the OTel part, and events the exporter has not sent yet when a backfill runs are counted by the backfill and then again by OTel when they arrive. Backfill does not move a source's "last event" time, which stays the time of the last OTel batch.

### Levels

Levels 1–4 use percentile rank within the user's active days of the last 365: `level = ceil(4 × rank / n)`, where `rank` counts active-day scores at or below the day's score. Ties take the higher level, so a new user's first good day is level 4 instead of the faintest green. `user_stats.level_cutoffs` stores the upper score bound of levels 1–3 (null when a level is empty). All knobs are in `src/server/scoring/config.ts`.

`user_stats` stores `last_active_date` with the streak, so a page read days later shows 0 once a full day has passed without activity.

## Milestones

Each milestone is one branch, built test-first, merged with a squash once tests, typecheck, lint and a production build pass.

1. **chore/plan**: this file.
2. **chore/scaffold**: T3 app (Next.js, tRPC, Drizzle, Auth.js GitHub, Tailwind), Docker Compose Postgres, Vitest and Playwright wired up, a `verify` script, CI that only runs checks, contributor docs.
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
14. **feat/cli**: the `prxmpt` package (login, connect, backfill, status, disconnect), the device flow and `/device`, the backfill and status routes, and `npx prxmpt` as the way to connect on the home, onboarding and settings pages.
15. **feat/live-server**: the CLI's default server is the production deployment, https://prxmpt.xyz.
16. **feat/npm-name**: the CLI is published as `@prxmpt/cli`; every page and message shows `npx @prxmpt/cli`.
17. **feat/codex-live**: live Codex activity, with sessions and active minutes worked out from its events; `connect` stops Codex sending command output; the privacy page says what the exporters send.
18. **feat/scroll-design**, **feat/scroll-badge**, **feat/scroll-share**: the year runs down the page and scrolling moves through it. Replaces the Track on every page, the badge, the share image and the icon, with colours checked against `globals.css` by a test.

## Next steps (out of scope for v1)

- `prxmpt import <export.zip>` for ChatGPT and Claude.ai data exports (the `chatgpt_export` and `claude_export` source kinds are kept for it).
- Gemini CLI event mapping. The receiver is source-agnostic; each tool needs its own attribute allowlist, checked against its docs.
- OTLP protobuf (`http/protobuf`) so users don't need to override the protocol.
- Cumulative-temporality metrics.
- Pruning `ingest_keys` rows older than the 365-day ingest window (older events are rejected anyway, so their keys are no longer needed).
- Leaderboards by absolute `score`.
- Time of day on the chart. It needs hour buckets in `daily_activity` (24 counts per day would do, still count-only), which is an ingest and storage change.
