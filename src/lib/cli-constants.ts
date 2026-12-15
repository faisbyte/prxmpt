// Values the CLI needs at runtime. Kept apart from cli-api.ts so the CLI's
// bundle doesn't pull in zod.

/** What people type to run the CLI: the npm package `@prxmpt/cli`. */
export const NPX_COMMAND = "npx @prxmpt/cli";

/**
 * The server the CLI talks to unless told otherwise. Pages served from
 * any other origin show the command with `--server <origin>`.
 */
export const DEFAULT_SERVER = "https://prxmpt.xyz";

/** Sources the CLI can read local history for. */
export const BACKFILL_SOURCES = ["claude_code", "codex"] as const;
export type BackfillSource = (typeof BACKFILL_SOURCES)[number];

/** How each source is named, on the server's sources and in the CLI. */
export const SOURCE_LABELS: Record<BackfillSource, string> = {
  claude_code: "Claude Code",
  codex: "Codex",
};
