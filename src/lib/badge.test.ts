import { describe, expect, test } from "vitest";

import { renderBadge } from "./badge";

const base = {
  handle: "ada",
  today: "2026-03-10",
  levels: new Map([
    ["2026-03-10", 4],
    ["2026-03-09", 2],
  ]),
  currentStreak: 2,
  activeDays: 2,
  site: "aiusage.example",
};

describe("renderBadge", () => {
  const svg = renderBadge(base);

  test("is a standalone SVG document with a title for screen readers", () => {
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(svg).toContain('role="img"');
    expect(svg).toMatch(
      /<title>@ada: 2-day streak, 2 active days in the last year \(self-reported\)<\/title>/,
    );
  });

  test("draws one cell per day up to today, coloured by level", () => {
    const cells = svg.match(/<rect class="d/g) ?? [];
    expect(cells.length).toBeGreaterThanOrEqual(365);
    expect(svg.match(/class="d4"/g)).toHaveLength(1);
    expect(svg.match(/class="d2"/g)).toHaveLength(1);
  });

  test("says the data is self-reported", () => {
    expect(svg).toContain("Self-reported");
  });

  test("shows the streak and active days", () => {
    expect(svg).toContain("2-day streak");
    expect(svg).toContain("2 active days");
  });

  test("light by default, with an opaque background so it reads on dark pages too", () => {
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain(".d4{fill:#1d4a13}");
  });

  test("the dark theme uses the dark ramp", () => {
    const dark = renderBadge({ ...base, theme: "dark" });
    expect(dark).toContain('fill="#0d1117"');
    expect(dark).toContain(".d4{fill:#9ad86f}");
  });

  test("escapes text", () => {
    const evil = renderBadge({ ...base, site: '<script>"&' });
    expect(evil).not.toContain("<script>");
    expect(evil).toContain("&lt;script&gt;&quot;&amp;");
  });
});
