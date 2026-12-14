# CLAUDE.md

prxmpt: a contribution-style heatmap of AI chat and coding-agent usage. Users connect Claude Code's OpenTelemetry exporter; the server keeps per-day counts only. See PLAN.md for milestones and design decisions.

## Commands

```bash
pnpm db:up          # Postgres 17 in Docker on localhost:55432 (dev, test and e2e databases)
pnpm dev            # Next.js dev server on :3000
pnpm db:generate    # write a migration after editing src/server/db/schema.ts
pnpm db:migrate     # apply migrations to DATABASE_URL
pnpm test:unit      # Vitest, pure functions (src/**/*.test.ts)
pnpm test:int       # Vitest against real Postgres (src/**/*.int.test.ts), resets prxmpt_test
pnpm test:e2e       # Playwright; builds the app and serves it on :3100 against prxmpt_e2e
pnpm format         # Prettier (with Tailwind class sorting)
pnpm verify         # typecheck + lint (zero warnings) + format check + all Vitest + production build
```

`pnpm verify` and `pnpm test:e2e` must both pass before a merge into main.

## Stack

Next.js 16 App Router, TypeScript 6 strict, tRPC 11, Drizzle ORM with the `postgres` driver, Auth.js v5 (GitHub, database sessions), Tailwind 4, Vitest, Playwright.

## Layout

- `src/server/db/schema.ts`: every table. Migrations live in `drizzle/` and are committed.
- `src/server/api/`: tRPC routers; `root.ts` registers them. `trpc.ts` wraps every procedure in a `trpc <path>` span and holds `logTrpcError`.
- `src/server/auth/`: Auth.js config.
- `src/server/scoring/`: `config.ts` holds every weight, cap and threshold. `score.ts`, `streaks.ts` and `score-user.ts` are pure; `recompute.ts` rebuilds `daily_scores` and `user_stats` for one user from `daily_activity`.
- `src/server/ingest/`: OTLP/HTTP JSON receiver. `parse.ts` turns payloads into count-only events (the attribute allowlist lives here), `store.ts` dedupes and upserts `daily_activity`, `http.ts` handles auth, rate limit, size limits and responses, `rate-limit.ts` is the per-token limiter.
- `src/server/telemetry.ts`: `inSpan` and `errorSummary` for the app's own tracing.
- `src/app/[handle]/`: public profile. `heatmap.tsx` is the grid, tooltip, legend and table view; the landing page reuses it with `src/lib/sample-activity.ts`.
- `src/app/badge/[handle]/route.ts` and `src/lib/badge.ts`: the README badge. Colours are hard-coded in `badge.ts` (light, and `?theme=dark`) because the SVG is rendered on its own as an image.
- `src/server/profile.ts`: `getProfile`, shared by the profile page (through tRPC) and the badge.
- `src/lib/heatmap.ts`: the 53×7 grid layout and month labels.
- `src/lib/dates.ts`: calendar dates are `YYYY-MM-DD` strings; `localDateOf(instant, tz)` buckets an instant.
- `tests/helpers/`: test-only utilities (`resetDb`, migrations for the test database).
- `e2e/`: Playwright specs.

## Conventions

- TDD: write the test, watch it fail for the expected reason, then write the code.
- Integration tests for anything touching ingest or scoring use the real database. No DB mocks.
- Use `import type { X }` for type-only imports. Inline `import { type X }` keeps a side-effect import under `verbatimModuleSyntax`, which once pulled the server router into the client bundle.
- `postgres` is in `serverExternalPackages`; keep it there.
- DB columns are snake_case (`casing: "snake_case"`); TypeScript properties are camelCase except the signal columns, which match the names in the scoring config.
- `daily_activity` holds raw counts. Caps are applied when scoring, never when storing.
- Never store prompt text, responses, tool inputs, commands or file contents.
- Never put request bodies, event attributes or error messages in spans or logs. Log `errorSummary(e)` (name and code), never `e` or `e.message`; don't use `span.recordException`. `no-leak.int.test.ts` checks this.
- Tests that ingest events pin the clock with `vi.useFakeTimers({ toFake: ["Date"] })`, because events older than 365 days are rejected.

## Design

Light graphite neutrals, one moss accent, Geist and Geist Mono. Tokens are in `src/styles/globals.css`. The heatmap is the one place with rich colour; its five levels are one hue with lightness falling step by step, and level 1 clears 2:1 against white (checked with the dataviz palette validator). Sources are shown as mono exporter ids (`claude-code`). Copy is plain and sentence case, with no exclamation marks.

## Git

- Branch from main for every change (`feat/`, `fix/`, `chore/`, `docs/`). Squash-merge after the checks above pass, delete the branch, push main.
- Commits are authored by the repo owner only. No `Co-Authored-By` trailers or "Generated with" lines anywhere. `.claude/settings.json` turns Claude Code attribution off.
- Never force-push or rewrite main. CI only runs checks.
