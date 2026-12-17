# Contributing

Thanks for taking a look. This file covers running the project, how the code is laid out, and the rules every change follows. PLAN.md explains the decisions behind it and DESIGN.md the visual design.

## Setup

Requirements: Node 22, pnpm 10 and Docker.

```sh
pnpm install
cp .env.example .env    # then fill in the GitHub OAuth values, see README.md
pnpm db:up              # Postgres 17 on localhost:55432, with dev, test and e2e databases
pnpm db:migrate
pnpm db:seed            # optional: four demo profiles
pnpm dev                # http://localhost:3000
```

## Commands

| Command                | What it does                                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm dev`             | Next.js dev server on :3000                                                                     |
| `pnpm db:generate`     | Write a migration after editing `src/server/db/schema.ts`                                       |
| `pnpm db:migrate`      | Apply migrations to `DATABASE_URL`                                                              |
| `pnpm db:seed`         | Replace the four `demo-*` profiles with a fresh year                                            |
| `pnpm test:unit`       | Pure functions (`src/**/*.test.ts`)                                                             |
| `pnpm test:components` | React components in jsdom (`src/**/*.test.tsx`)                                                 |
| `pnpm test:int`        | Against real Postgres (`src/**/*.int.test.ts`); resets `prxmpt_test`                            |
| `pnpm test:cli`        | The CLI (`cli/**/*.test.ts`), with a fake server and a temporary home directory                 |
| `pnpm test:e2e`        | Playwright: builds the app, serves it on :3100 against `prxmpt_e2e`, with axe and visual checks |
| `pnpm verify`          | Typecheck, lint (zero warnings), format check, every Vitest suite and a production build        |
| `pnpm cli <command>`   | Run the CLI from source (add `--server http://localhost:3000`, or it talks to prxmpt.xyz)       |
| `pnpm cli:build`       | Bundle the CLI to `cli/dist/prxmpt.mjs`                                                         |
| `pnpm icons`           | Render `favicon.ico` and `apple-icon.png` from `src/app/icon.svg`                               |
| `pnpm format`          | Prettier, with Tailwind class sorting                                                           |

The first e2e run needs `pnpm exec playwright install chromium`. `pnpm verify` and `pnpm test:e2e` must both pass before a change is merged.

## Stack

Next.js 16 App Router, TypeScript 6 (strict), tRPC 11, Drizzle ORM with the `postgres` driver, Auth.js v5 (GitHub, database sessions), Tailwind 4, Vitest and Playwright. The CLI is plain Node with no runtime dependencies, bundled with esbuild.

## Layout

- `src/server/db/schema.ts`: every table. Migrations live in `drizzle/` and are committed.
- `src/server/api/`: tRPC routers, registered in `root.ts`. `trpc.ts` wraps every procedure in a `trpc <path>` span.
- `src/server/auth/`: Auth.js configuration.
- `src/server/scoring/`: `config.ts` holds every weight, cap and threshold. `score.ts`, `streaks.ts` and `score-user.ts` are pure; `recompute.ts` rebuilds a user's `daily_scores` and `user_stats` from `daily_activity`.
- `src/server/ingest/`: the OTLP/HTTP JSON receiver. `parse.ts` turns payloads into count-only events and holds the attribute allowlist, `session-time.ts` works out sessions and active minutes for tools that don't report them (Codex), `store.ts` dedupes and upserts `daily_activity`, `http.ts` handles auth, rate limits, size limits and responses.
- `src/server/cli/`: the server side of the CLI. `device.ts` is the device authorization flow (approved on `/device`), `backfill.ts` stores backfilled days, `status.ts` answers `prxmpt status`, and `http.ts` wraps the token-authenticated routes.
- `src/lib/cli-api.ts`: the request schemas shared by the routes and the CLI. `cli-constants.ts` holds what the CLI bundle needs without zod.
- `cli/`: the `prxmpt` npm package. `commands.ts` holds the commands; `claude-settings.ts` and `codex-config.ts` plan and undo config edits as pure functions; `history.ts` turns local transcripts into daily counts; `token-store.ts` uses the system keychain or a private file; `context.ts` is the injected environment that tests replace.
- `src/app/[handle]/`: the public profile, its table view, model list and share image.
- `src/app/_components/year-scroll.tsx`: the year down the page, with its reading line and figures. `year-overview.tsx` is the same year on its side, and `profile-year.tsx` joins the two on a profile. `share-card.tsx` is the Open Graph card.
- `src/app/badge/[handle]/route.ts` and `src/lib/badge.ts`: the README badge, a standalone SVG.
- `src/lib/track.ts`: pure functions over a year of days (scales, streaks, text summaries). `spine.ts` turns them into positions and SVG paths for the pages, badge and share image.
- `src/lib/themes.ts`: the site's colours for pictures drawn without its stylesheet. A test compares them with `globals.css`.
- `src/server/demo/`: the demo personas and `seedDemo`.
- `src/server/telemetry.ts`: `inSpan` and `errorSummary`, for the app's own tracing.
- `tests/helpers/`: test utilities. `e2e/`: Playwright specs, with visual baselines in `e2e/__screenshots__/<platform>/`.

## Rules

**Privacy**

- Never store prompt text, responses, tool inputs, commands or file contents. `daily_activity` holds raw counts only.
- Never put request bodies, event attributes or error messages in spans or logs. Log `errorSummary(e)` (name and code), never `e` or `e.message`, and don't use `span.recordException`. The `no-leak` integration tests check this.

**Tests**

- Write the test first and watch it fail for the expected reason, then write the code.
- Anything touching ingest or scoring is tested against the real database, without mocks.
- Tests that ingest events pin the clock with `vi.useFakeTimers({ toFake: ["Date"] })`, because events older than 365 days are rejected.
- CLI tests never touch the real home directory: they use a temporary `home` and a fake server.
- Visual baselines are compared locally only. After a visual change, run `pnpm exec playwright test e2e/visual.spec.ts --update-snapshots` and review the new images.

**Code**

- Use `import type { X }` for type-only imports. Inline `import { type X }` keeps a side-effect import under `verbatimModuleSyntax`.
- Keep `postgres` in `serverExternalPackages`.
- Database columns are snake_case; TypeScript properties are camelCase, except the signal columns, which match the names in the scoring config.
- Caps are applied when scoring, never when storing.
- The CLI may import from `src/lib` only modules that don't pull in zod or server code. Check that `cli/dist/prxmpt.mjs` stays small after changing its imports.

**Design**

White page, black type, and two inks that only ever mean you (vermilion, prompts) and agents (sea green, minutes). Tokens are in `src/styles/globals.css`. Copy is plain and sentence case, with no exclamation marks. See DESIGN.md.

## Pull requests

Branch from `main` (`feat/`, `fix/`, `chore/`, `docs/`), keep each pull request to one change, and make sure `pnpm verify` and `pnpm test:e2e` pass. Changes are squash-merged.
