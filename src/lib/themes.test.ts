import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

import { THEMES } from "./themes";

/** The colour tokens of globals.css, as the website shows them. */
function siteTokens(theme: "light" | "dark") {
  const css = readFileSync("src/styles/globals.css", "utf8");
  const dark = css.indexOf("@media (prefers-color-scheme: dark)");
  const block = theme === "dark" ? css.slice(dark) : css.slice(0, dark);
  const tokens: Record<string, string> = {};
  for (const [, name, value] of block.matchAll(
    /--color-([\w-]+):\s*(#[0-9a-f]{6})/g,
  )) {
    tokens[name!] ??= value!;
  }
  return tokens;
}

test.each(["light", "dark"] as const)(
  "the fixed %s colours are the website's tokens",
  (theme) => {
    const site = siteTokens(theme);
    expect(THEMES[theme]).toEqual({
      page: site.page,
      ink: site.ink,
      ink2: site["ink-2"],
      ink3: site["ink-3"],
      you: site.you,
      agents: site.agents,
      quiet: site.quiet,
      longest: site["streak-longest"],
      border: expect.stringMatching(/^#[0-9a-f]{6}$/) as string,
    });
  },
);

test("the browser icon uses the dark theme's colours", () => {
  const icon = readFileSync("src/app/icon.svg", "utf8");
  const colours = [...icon.matchAll(/fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
  const { page, you, agents } = THEMES.dark;
  expect(colours).toEqual([page, you, agents]);
});
