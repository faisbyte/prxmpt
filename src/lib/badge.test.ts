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

  test("marks today with the playhead", () => {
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

  test("light by default, with an opaque background so it reads on dark pages too", () => {
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain(".y{fill:#3155d6}");
    expect(svg).toContain(".a{fill:#b26a00}");
  });

  test("the dark theme uses the dark steps", () => {
    const dark = renderBadge({ ...base, theme: "dark" });
    expect(dark).toContain('fill="#181b20"');
    expect(dark).toContain(".y{fill:#6d89f2}");
    expect(dark).toContain(".a{fill:#d4841a}");
  });

  test("an empty year still renders the line and the playhead", () => {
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
