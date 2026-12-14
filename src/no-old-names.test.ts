// The product was renamed to prxmpt. This fails if an old name, or the old
// token prefix, comes back anywhere in the repository.

import { spawnSync } from "node:child_process";

import { expect, test } from "vitest";

/** Old identifiers in any case: AI-usage, ai_usage, AiUsage, aiu_. */
const OLD_IDENTIFIERS = /ai[-_]?usage|aiu_/i;
/** The old display name. The everyday phrase "AI usage" is fine. */
const OLD_TITLE = /AI Usage/;

/** Intentional mentions, as `path:line`. */
const ALLOWED = new Set([
  "PLAN.md:The product was called AI-usage until 2026-12-14. Tokens issued before the rename start with `aiu_`.",
]);

test("the old product name appears nowhere outside the allowlist", () => {
  // -I skips binary files; --untracked also checks files not yet added.
  const { stdout } = spawnSync(
    "git",
    [
      "grep",
      "-I",
      "-i",
      "-E",
      "--untracked",
      "ai[-_ ]?usage|aiu_",
      "--",
      ":!src/no-old-names.test.ts",
    ],
    { encoding: "utf8" },
  );

  const found = stdout
    .split("\n")
    .filter((line) => OLD_IDENTIFIERS.test(line) || OLD_TITLE.test(line))
    .filter((line) => !ALLOWED.has(line));

  expect(found).toEqual([]);
});
