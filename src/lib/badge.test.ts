import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import { renderBadge } from "./badge";
import { trackDays } from "./track";

const today = "2026-03-10";
const days = trackDays([], today);
days[364] = { ...days[364]!, you: 12, agents: 40, active: true };
days[363] = { ...days[363]!, you: 0, agents: 25, active: true };

const base = {
  handle: "ada",
  days,
  currentStreak: 2,
  activeDays: 2,
  site: "prxmpt.example",
};

const paths = (svg: string, cls: string) =>
  svg.match(new RegExp(`<path class="${cls}" d="([^"]*)"`))?.[1] ?? "";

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

describe("renderBadge", () => {
  const svg = renderBadge(base);

  test("is a standalone SVG document with a title for screen readers", () => {
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(svg).toContain('role="img"');
    expect(svg).toMatch(
      /<title>@ada: 2-day streak, 2 active days in the last year \(self-reported\)<\/title>/,
    );
  });

  test("loads nothing: no script, links, external images or web fonts", () => {
    expect(svg).not.toMatch(/<script|href=|url\(|@import|@font-face|<image/i);
  });

  test("uses only system fonts", () => {
    expect(svg).toMatch(/font-family:[^;}]*system-ui/);
  });

  test("draws the year as weekly bars: prompts up, agent minutes down", () => {
    // Both days fall in the last weekly bin.
    expect(paths(svg, "y").match(/M/g)).toHaveLength(1);
    expect(paths(svg, "a").match(/M/g)).toHaveLength(1);
  });

  test("streak marks follow daily runs, not weekly bins", () => {
    // Every other day: every week has activity, but no run is longer than
    // the current two days.
    const alternate = trackDays([], today).map((d, i) => ({
      ...d,
      you: 3,
      active: i % 2 === 0 || i >= 363,
    }));
    const svg = renderBadge({ ...base, days: alternate });
    expect(paths(svg, "lng")).toBe("");
    const width = Number(/h([\d.]+)v/.exec(paths(svg, "cur"))?.[1]);
    expect(width).toBeLessThan(10);
  });

  test("marks today", () => {
    expect(svg).toContain('class="ph"');
  });

  test("shows the streak and active days, and says the data is self-reported", () => {
    expect(svg).toContain("2-day streak");
    expect(svg).toContain("2 active days");
    expect(svg).toMatch(/[Ss]elf-reported/);
    expect(svg).toContain("prxmpt.example");
  });

  test("labels the two series", () => {
    expect(svg).toContain(">You<");
    expect(svg).toContain(">Agents<");
  });

  test("says when there is no current streak", () => {
    expect(renderBadge({ ...base, currentStreak: 0 })).toContain(
      "No current streak",
    );
  });

  test.each(["light", "dark"] as const)(
    "the %s badge uses the website's own colours",
    (theme) => {
      const site = siteTokens(theme);
      const svg = renderBadge({ ...base, theme });
      expect(svg).toContain(`.y{fill:${site.you}}`);
      expect(svg).toContain(`.a{fill:${site.agents}}`);
      expect(svg).toContain(`.q{fill:${site.quiet}}`);
      expect(svg).toContain(`.lng{fill:${site["streak-longest"]}}`);
      expect(svg).toContain(`.cap,.cur,.ph{fill:${site.ink}}`);
      // Opaque, so it reads on any page it is pasted into.
      expect(svg).toMatch(
        new RegExp(`<rect [^>]*width="479"[^>]*fill="${site.page}"`),
      );
    },
  );

  test("is light unless asked otherwise", () => {
    expect(svg).toBe(renderBadge({ ...base, theme: "light" }));
  });

  test("has square corners, like the site", () => {
    expect(svg).not.toMatch(/ rx=/);
  });

  test("draws the streak on the centre line", () => {
    const axis = Number(/<path class="ax" d="M0 ([\d.]+)H/.exec(svg)?.[1]);
    const [, top, height] =
      /^M[\d.]+ ([\d.]+)h[\d.]+v([\d.]+)/.exec(paths(svg, "cur")) ?? [];
    expect(Number(top) + Number(height) / 2).toBe(axis);
  });

  test("an empty year still renders the line and today's marker", () => {
    const empty = renderBadge({
      ...base,
      days: trackDays([], today),
      currentStreak: 0,
      activeDays: 0,
    });
    expect(paths(empty, "y")).toBe("");
    expect(empty).toContain('class="ax"');
    expect(empty).toContain('class="ph"');
  });

  test("escapes text", () => {
    const evil = renderBadge({ ...base, site: '<script>"&' });
    expect(evil).not.toContain("<script>");
    expect(evil).toContain("&lt;script&gt;&quot;&amp;");
  });
});
