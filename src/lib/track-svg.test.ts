import { describe, expect, test } from "vitest";

import { layoutTrack, trackDays, type TrackDay } from "./track";
import { trackPaths } from "./track-svg";

const today = "2026-03-10";

function year(edit: (days: TrackDay[]) => void) {
  const days = trackDays([], today);
  edit(days);
  return layoutTrack(days, { width: 730, rowHeight: 100, rows: 1 });
}

const segments = (d: string) => d.match(/M/g)?.length ?? 0;

describe("trackPaths", () => {
  test("an empty year is only the centre line", () => {
    const paths = trackPaths(year(() => undefined));
    expect(paths).toMatchObject({
      you: "",
      agents: "",
      quiet: "",
      caps: "",
      current: "",
      longest: "",
    });
    expect(paths.axis).toBe("M0 45H730");
  });

  test("an active day draws one bar up for prompts and one down for agents", () => {
    const track = year((days) => {
      days[364] = { ...days[364]!, you: 9, agents: 30, active: true };
    });
    const paths = trackPaths(track);
    const bar = track.rows[0]!.bars[364]!;
    expect(segments(paths.you)).toBe(1);
    expect(segments(paths.agents)).toBe(1);
    // Up: from the line minus the gap, `up` tall. Down: mirrored.
    expect(paths.you).toBe(`M728.3 ${44 - bar.up}h1.4v${bar.up}h-1.4z`);
    expect(paths.agents).toBe(`M728.3 46h1.4v${bar.down}h-1.4z`);
  });

  test("a day under the threshold is drawn quiet on both sides", () => {
    const paths = trackPaths(
      year((days) => {
        days[10] = { ...days[10]!, you: 1, agents: 2, active: false };
      }),
    );
    expect(paths.you).toBe("");
    expect(segments(paths.quiet)).toBe(2);
  });

  test("a clipped day gets a cap mark beyond its bar", () => {
    const track = year((days) => {
      for (let i = 0; i < 40; i++) {
        days[i] = { ...days[i]!, you: 2, active: true };
      }
      days[300] = { ...days[300]!, you: 5_000, active: true };
    });
    const paths = trackPaths(track);
    expect(segments(paths.caps)).toBe(1);
    expect(paths.caps).toMatch(/^M600\.3 /);
  });

  test("the current and longest streaks are separate marks", () => {
    const paths = trackPaths(
      year((days) => {
        for (const i of [100, 101, 102, 363, 364]) {
          days[i] = { ...days[i]!, you: 3, active: true };
        }
      }),
    );
    expect(segments(paths.current)).toBe(1);
    expect(segments(paths.longest)).toBe(1);
    expect(paths.current).toMatch(/^M726\.3 93\.5h3\.4v3h-3\.4z$/);
  });

  test("coordinates are rounded to two decimals", () => {
    const days = trackDays([], today);
    days[5] = { ...days[5]!, you: 3, active: true };
    const track = layoutTrack(days, { width: 333, rowHeight: 77, rows: 3 });
    const all = Object.values(trackPaths(track)).join(" ");
    expect(all).not.toMatch(/\d\.\d{3}/);
  });
});
