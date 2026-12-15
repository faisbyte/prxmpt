# CLAUDE.md

prxmpt: a year of AI chat and coding-agent usage drawn as one Track (prompts above the line, agent minutes below). Users connect Claude Code's OpenTelemetry exporter with `npx prxmpt` (the CLI in `cli/`), which can also backfill daily counts from local history; the server keeps per-day counts only. See PLAN.md for milestones and design decisions, DESIGN.md for the visual design.

## Commands

```bash
pnpm db:up          # Postgres 17 in Docker on localhost:55432 (dev, test and e2e databases)
pnpm dev            # Next.js dev server on :3000
pnpm db:generate    # write a migration after editing src/server/db/schema.ts
pnpm db:migrate     # apply migrations to DATABASE_URL
pnpm db:seed        # replace the four demo-* profiles in DATABASE_URL with a fresh year
pnpm test:unit      # Vitest, pure functions (src/**/*.test.ts)
pnpm test:components # Vitest + jsdom + Testing Library (src/**/*.test.tsx)
pnpm test:int       # Vitest against real Postgres (src/**/*.int.test.ts), resets prxmpt_test
pnpm test:cli       # Vitest for the CLI (cli/**/*.test.ts), fake server and temp HOME
pnpm cli <command>  # run the CLI from source
pnpm cli:build      # bundle the CLI to cli/dist/prxmpt.mjs (esbuild, no runtime dependencies)
pnpm test:e2e       # Playwright; builds the app and serves it on :3100 against prxmpt_e2e (seeded with the demo profiles), including axe and visual snapshots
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
- `src/server/cli/`: the CLI's server side. `device.ts` is the device authorization flow (`/api/cli/device/*`, approved on `/device`), `backfill.ts` stores backfilled days (reconciliation with OTel is in PLAN.md, "Backfill"), `status.ts` answers `prxmpt status`, and `http.ts` wraps the bearer-token routes with a span, auth and the rate limit.
- `src/lib/cli-api.ts`: the zod schemas shared by the routes and the CLI. `cli-constants.ts` holds what the CLI bundle needs without zod.
- `cli/`: the `prxmpt` npm package. `commands.ts` holds the commands, `claude-settings.ts` and `codex-config.ts` plan and undo config edits as pure functions, `history.ts` turns local transcripts into daily counts, `token-store.ts` picks the keychain or a 0600 file, and `context.ts` is the injected environment (home, env, fetch, prompts) that tests replace.
- `src/server/telemetry.ts`: `inSpan` and `errorSummary` for the app's own tracing.
- `src/app/[handle]/`: public profile, its table view (`day-table.tsx`), model list and share image (`opengraph-image.tsx`).
- `src/app/_components/track-view.tsx`: the interactive Track (a slider over the year with a readout and legend). The landing page shows it with demo data. `share-card.tsx` is the Open Graph card; its Archivo fonts are in `assets/fonts`.
- `src/app/icon.svg`: the favicon, the header's Track mark on a dark tile. `favicon.ico` and `apple-icon.png` next to it are rendered from it with `pnpm icons`.
- `src/app/badge/[handle]/route.ts` and `src/lib/badge.ts`: the README badge. Colours are hard-coded in `badge.ts` (light, and `?theme=dark`) because the SVG is rendered on its own as an image.
- `src/server/profile.ts`: `getProfile`, shared by the profile page (through tRPC) and the badge.
- `src/lib/track.ts`: pure mapping from days to the Track (scales, layout, streak runs, text summaries). `track-svg.ts` turns a layout into SVG paths, shared by the profile, the badge and the share image.
- `src/server/demo/`: the demo personas (pure, offset-based so they look the same on any date) and `seedDemo`.
- `e2e/__screenshots__/<platform>/`: visual baselines. CI sets `ignoreSnapshots`, so pixels are only compared locally; update them with `pnpm exec playwright test e2e/visual.spec.ts --update-snapshots` and review the images.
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
- CLI tests never touch the real home directory: they build a `Context` with a temp `home` and a fake server, and e2e runs the built CLI with `HOME` set to a temp directory and `PRXMPT_TOKEN_STORE=file`.
- The CLI bundle imports from `src/lib` only modules that don't pull in zod or server code; check `cli/dist/prxmpt.mjs` stays small after changing its imports.
- Tests that ingest events pin the clock with `vi.useFakeTimers({ toFake: ["Date"] })`, because events older than 365 days are rejected.

## Design

Cool grey neutrals, Archivo (headlines and big figures set wide with the `wide` utility) and Geist Mono for exporter ids, tokens and code. Tokens are in `src/styles/globals.css`, light and dark by `prefers-color-scheme`. Colour is spent on the Track only: cobalt is you (prompts), amber is agents (minutes), and both steps per theme pass the dataviz palette validator. Cobalt is also the focus and link colour. The badge and share card hard-code the same values. The playhead is the signature detail; the Track's play-in is the only ambient motion and is off under `prefers-reduced-motion`. Copy is plain and sentence case, with no exclamation marks.

## Git

- Branch from main for every change (`feat/`, `fix/`, `chore/`, `docs/`). Squash-merge after the checks above pass, delete the branch, push main.
- Commits are authored by the repo owner only. No `Co-Authored-By` trailers or "Generated with" lines anywhere. `.claude/settings.json` turns Claude Code attribution off.
- Never force-push or rewrite main. CI only runs checks.
