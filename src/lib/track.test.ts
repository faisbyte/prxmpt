import { describe, expect, test } from "vitest";

import { addDays, localDateOf } from "./dates";
import {
  agentsOnly,
  binDays,
  describeDay,
  layoutTrack,
  signalScale,
  streakRuns,
  trackDays,
  trackSummary,
  type TrackDay,
} from "./track";

const day = (
  date: string,
  prompts: number,
  activeMinutes: number,
  level = prompts + activeMinutes > 0 ? 2 : 0,
) => ({
  date,
  level,
  sources: [
    { kind: "claude_code", prompts, activeMinutes, sessions: 0, toolCalls: 0 },
  ],
});

/** A run of TrackDays ending at `today`, built from [you, agents, active] triples. */
function run(today: string, values: [number, number, boolean][]): TrackDay[] {
  return values.map(([you, agents, active], i) => ({
    date: addDays(today, i - values.length + 1),
    you,
    agents,
    active,
  }));
}

describe("trackDays", () => {
  test("is 365 consecutive days ending today, oldest first", () => {
    const days = trackDays([], "2026-03-10");
    expect(days).toHaveLength(365);
    expect(days[0]!.date).toBe("2025-03-11");
    expect(days.at(-1)!.date).toBe("2026-03-10");
    for (let i = 1; i < days.length; i++) {
      expect(days[i]!.date).toBe(addDays(days[i - 1]!.date, 1));
    }
  });

  test("an empty year is all zeros and inactive", () => {
    const days = trackDays([], "2026-03-10");
    expect(days.every((d) => d.you === 0 && d.agents === 0 && !d.active)).toBe(
      true,
    );
  });

  test("sums prompts and agent minutes across sources", () => {
    const [d] = trackDays(
      [
        {
          date: "2026-03-10",
          level: 3,
          sources: [
            {
              kind: "claude_code",
              prompts: 4,
              activeMinutes: 30,
              sessions: 1,
              toolCalls: 9,
            },
            {
              kind: "codex",
              prompts: 2,
              activeMinutes: 12,
              sessions: 1,
              toolCalls: 0,
            },
          ],
        },
      ],
      "2026-03-10",
      1,
    );
    expect(d).toEqual({ date: "2026-03-10", you: 6, agents: 42, active: true });
  });

  test("a day under the active threshold keeps its counts but is not active", () => {
    const [d] = trackDays([day("2026-03-10", 1, 0, 0)], "2026-03-10", 1);
    expect(d).toMatchObject({ you: 1, active: false });
  });

  test("ignores days outside the window", () => {
    const days = trackDays(
      [day("2024-01-01", 5, 5), day("2026-03-11", 5, 5)],
      "2026-03-10",
    );
    expect(days.some((d) => d.you > 0)).toBe(false);
  });

  test("spans a leap day without gaps or repeats", () => {
    const days = trackDays([], "2028-03-01");
    expect(days.map((d) => d.date)).toContain("2028-02-29");
    expect(new Set(days.map((d) => d.date)).size).toBe(365);
    expect(days[0]!.date).toBe("2027-03-03");
  });

  test("ends on the user's local today, not the UTC date", () => {
    // 11:00 UTC on 31 Dec is already 1 Jan in Kiritimati (UTC+14)
    // and still 31 Dec in Pago Pago (UTC-11).
    const instant = new Date("2026-12-31T11:00:00Z");
    const east = trackDays([], localDateOf(instant, "Pacific/Kiritimati"));
    const west = trackDays([], localDateOf(instant, "Pacific/Pago_Pago"));
    expect(east.at(-1)!.date).toBe("2027-01-01");
    expect(west.at(-1)!.date).toBe("2026-12-31");
  });
});

describe("signalScale", () => {
  test("zero is zero height", () => {
    expect(signalScale([0, 4, 9])(0)).toEqual({ h: 0, clipped: false });
  });

  test("an empty year never divides by zero", () => {
    expect(signalScale([])(0)).toEqual({ h: 0, clipped: false });
    expect(signalScale([0, 0])(3)).toEqual({ h: 1, clipped: true });
  });

  test("a single active day fills the height", () => {
    expect(signalScale([0, 0, 7])(7)).toEqual({ h: 1, clipped: false });
  });

  test("grows with the square root, so small days stay visible", () => {
    const scale = signalScale([1, 4, 16, 100]);
    expect(scale(100).h).toBe(1);
    expect(scale(25).h).toBeCloseTo(0.5);
    expect(scale(1).h).toBeCloseTo(0.1);
  });

  test("a huge outlier is clipped instead of flattening the rest of the year", () => {
    const values = [
      ...Array.from({ length: 99 }, (_, i) => (i % 20) + 1),
      50_000,
    ];
    const scale = signalScale(values);
    // The reference is twice the 95th percentile (19), capped at the maximum.
    expect(scale(50_000)).toEqual({ h: 1, clipped: true });
    expect(scale(38)).toEqual({ h: 1, clipped: false });
    expect(scale(20).h).toBeCloseTo(Math.sqrt(20 / 38));
    expect(scale(10).h).toBeGreaterThan(0.5);
  });

  test("never returns a negative height", () => {
    expect(signalScale([3, 9])(-4)).toEqual({ h: 0, clipped: false });
  });
});

describe("streakRuns", () => {
  const today = "2026-03-10";

  test("no active days, no streaks", () => {
    expect(streakRuns(run(today, [[0, 0, false]]))).toEqual({
      current: null,
      longest: null,
    });
  });

  test("a run ending today is the current streak", () => {
    const days = run(today, [
      [1, 0, false],
      [5, 0, true],
      [5, 0, true],
    ]);
    expect(streakRuns(days).current).toEqual({ from: 1, to: 2, length: 2 });
  });

  test("a run ending yesterday still counts while today is inactive", () => {
    const days = run(today, [
      [5, 0, true],
      [5, 0, true],
      [0, 0, false],
    ]);
    expect(streakRuns(days).current).toEqual({ from: 0, to: 1, length: 2 });
  });

  test("a run that ended two days ago is not current", () => {
    const days = run(today, [
      [5, 0, true],
      [0, 0, false],
      [0, 0, false],
    ]);
    expect(streakRuns(days)).toEqual({
      current: null,
      longest: { from: 0, to: 0, length: 1 },
    });
  });

  test("longest is reported only when it is not the current run", () => {
    const days = run(today, [
      [5, 0, true],
      [5, 0, true],
      [5, 0, true],
      [0, 0, false],
      [5, 0, true],
    ]);
    expect(streakRuns(days)).toEqual({
      current: { from: 4, to: 4, length: 1 },
      longest: { from: 0, to: 2, length: 3 },
    });
    const allCurrent = run(today, [
      [5, 0, true],
      [5, 0, true],
    ]);
    expect(streakRuns(allCurrent).longest).toBeNull();
  });

  test("ties for longest go to the most recent run", () => {
    const days = run(today, [
      [5, 0, true],
      [0, 0, false],
      [5, 0, true],
      [0, 0, false],
      [0, 0, false],
    ]);
    expect(streakRuns(days).longest).toEqual({ from: 2, to: 2, length: 1 });
  });

  test("a streak covering the whole window starts at the first day", () => {
    const days = trackDays([], today).map((d) => ({ ...d, active: true }));
    expect(streakRuns(days).current).toEqual({ from: 0, to: 364, length: 365 });
  });
});

describe("binDays", () => {
  test("groups from the end so the last bin ends today", () => {
    const days = run("2026-03-10", [
      [1, 0, false],
      [1, 0, true],
      [1, 2, false],
      [1, 0, false],
      [0, 3, true],
    ]);
    expect(binDays(days, 2)).toEqual([
      { date: days[0]!.date, you: 1, agents: 0, active: false },
      { date: days[1]!.date, you: 2, agents: 2, active: true },
      { date: days[3]!.date, you: 1, agents: 3, active: true },
    ]);
  });

  test("a year in weeks is 53 bins", () => {
    expect(binDays(trackDays([], "2026-03-10"), 7)).toHaveLength(53);
  });
});

describe("layoutTrack", () => {
  const today = "2026-03-10";
  const year = trackDays(
    [
      day(today, 10, 60),
      day(addDays(today, -1), 0, 30),
      day("2026-01-01", 4, 0, 0),
    ],
    today,
  );

  test("one row: one slot per day across the full width", () => {
    const track = layoutTrack(year, { width: 730, rowHeight: 100, rows: 1 });
    expect(track.width).toBe(730);
    expect(track.rows).toHaveLength(1);
    const [row] = track.rows;
    expect(row!.bars).toHaveLength(365);
    expect(row!.bars[0]!.x).toBeCloseTo(0.3);
    expect(row!.bars[364]!.x + row!.bars[364]!.width).toBeLessThanOrEqual(730);
    expect(row!.slot).toBe(2);
  });

  test("empty days have no bars above or below", () => {
    const bar = layoutTrack(year, { width: 730, rowHeight: 100, rows: 1 })
      .rows[0]!.bars[0]!;
    expect(bar).toMatchObject({ up: 0, down: 0 });
  });

  test("prompts go up, agent minutes go down, each on its own scale", () => {
    const track = layoutTrack(year, { width: 730, rowHeight: 100, rows: 1 });
    const bars = track.rows[0]!.bars;
    const last = bars[364]!;
    expect(last.up).toBeCloseTo(track.half);
    expect(last.down).toBeCloseTo(track.half);
    const yesterday = bars[363]!;
    expect(yesterday.up).toBe(0);
    expect(yesterday.down).toBeCloseTo(track.half * Math.sqrt(30 / 60));
  });

  test("a day with agent minutes and no prompts is agents only", () => {
    expect(agentsOnly(year[363]!)).toBe(true);
    expect(agentsOnly(year[364]!)).toBe(false);
    expect(agentsOnly({ ...year[363]!, agents: 0 })).toBe(false);
  });

  test("a day under the threshold is drawn quiet", () => {
    const bars = layoutTrack(year, { width: 730, rowHeight: 100, rows: 1 })
      .rows[0]!.bars;
    const quiet = bars.find((b) => b.date === "2026-01-01")!;
    expect(quiet.tone).toBe("quiet");
    expect(bars[364]!.tone).toBe("active");
  });

  test("tiny values still get a visible bar", () => {
    const days = trackDays(
      [day(today, 1, 0), day(addDays(today, -1), 40_000, 0)],
      today,
    );
    const bar = layoutTrack(days, { width: 730, rowHeight: 100, rows: 1 })
      .rows[0]!.bars[364]!;
    expect(bar.up).toBeGreaterThanOrEqual(1.5);
  });

  test("four rows split the year into quarters stacked top to bottom", () => {
    const track = layoutTrack(year, { width: 300, rowHeight: 80, rows: 4 });
    expect(track.rows.map((r) => [r.from, r.to])).toEqual([
      [0, 92],
      [92, 184],
      [184, 276],
      [276, 365],
    ]);
    expect(track.rows.map((r) => r.y)).toEqual([0, 80, 160, 240]);
    expect(track.height).toBe(320);
    expect(track.rows[3]!.bars.at(-1)!.date).toBe(today);
  });

  test("the playhead index maps to a row and an x position", () => {
    const track = layoutTrack(year, { width: 300, rowHeight: 80, rows: 4 });
    expect(track.locate(0)).toMatchObject({ row: 0, x: 300 / 92 / 2 });
    expect(track.locate(364)).toMatchObject({ row: 3 });
    expect(track.locate(92)).toMatchObject({ row: 1 });
  });

  test("a point on the track maps back to the nearest day", () => {
    const track = layoutTrack(year, { width: 730, rowHeight: 100, rows: 1 });
    expect(track.indexAt(0, 50)).toBe(0);
    expect(track.indexAt(729, 50)).toBe(364);
    expect(track.indexAt(201, 50)).toBe(100);
    expect(track.indexAt(-30, 50)).toBe(0);
    expect(track.indexAt(9999, 50)).toBe(364);
    const quarters = layoutTrack(year, { width: 300, rowHeight: 80, rows: 4 });
    expect(quarters.indexAt(0, 85)).toBe(92);
  });

  test("month marks sit on the first day of each month in a row", () => {
    const track = layoutTrack(year, { width: 730, rowHeight: 100, rows: 1 });
    const months = track.rows[0]!.months;
    expect(months.map((m) => m.label)).toEqual([
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
      "Jan",
      "Feb",
      "Mar",
    ]);
    expect(months[0]!.x).toBe(track.rows[0]!.bars[21]!.x);
  });

  test("streaks can be given, for binned days whose own runs mean nothing", () => {
    const weeks = binDays(
      trackDays([], today).map((d) => ({ ...d, active: true })),
      7,
    );
    const track = layoutTrack(weeks, {
      width: 530,
      rowHeight: 64,
      rows: 1,
      runs: { current: { from: 50, to: 52, length: 17 }, longest: null },
    });
    const [mark] = track.rows[0]!.streaks;
    expect(track.rows[0]!.streaks).toHaveLength(1);
    expect(mark).toMatchObject({ kind: "current", length: 17, last: true });
    expect(mark!.x1).toBeCloseTo(track.rows[0]!.bars[50]!.x);
  });

  test("streak marks sit in the band under the waveform", () => {
    const track = layoutTrack(year, { width: 730, rowHeight: 100, rows: 1 });
    const row = track.rows[0]!;
    expect(row.bottom).toBe(row.mid + track.half + 1);
    expect(row.streakY).toBeGreaterThan(row.bottom);
    expect(row.streakY + 3).toBeLessThanOrEqual(row.y + track.rowHeight);
  });

  test("streak marks span their days and split across rows", () => {
    const days = trackDays([], today).map((d, i) => ({
      ...d,
      active: i >= 80,
    }));
    const track = layoutTrack(days, { width: 300, rowHeight: 80, rows: 4 });
    const marks = track.rows.flatMap((r) => r.streaks);
    expect(marks.every((m) => m.kind === "current")).toBe(true);
    expect(marks).toHaveLength(4);
    expect(marks[0]!.x1).toBeCloseTo(track.rows[0]!.bars[80]!.x);
    expect(marks.at(-1)!.last).toBe(true);
    expect(marks.slice(0, -1).every((m) => !m.last)).toBe(true);
  });
});

describe("describeDay", () => {
  test("lists what happened", () => {
    expect(
      describeDay({
        date: "2026-03-10",
        you: 12,
        agents: 48,
        active: true,
      }),
    ).toBe("Tue, 10 Mar 2026: 12 prompts, 48 agent minutes");
  });

  test("names agent-only and empty days", () => {
    expect(
      describeDay({ date: "2026-03-10", you: 0, agents: 5, active: true }),
    ).toBe("Tue, 10 Mar 2026: agents only, 5 agent minutes");
    expect(
      describeDay({ date: "2026-03-10", you: 0, agents: 0, active: false }),
    ).toBe("Tue, 10 Mar 2026: no activity");
  });

  test("says when a day is under the active threshold", () => {
    expect(
      describeDay({ date: "2026-03-10", you: 1, agents: 0, active: false }),
    ).toBe("Tue, 10 Mar 2026: 1 prompt, under the active threshold");
  });
});

describe("trackSummary", () => {
  const today = "2026-03-10";

  test("summarises a year for screen readers", () => {
    const days = run(today, [
      [3, 0, true],
      [0, 20, true],
      [9, 50, true],
      [0, 0, false],
    ]);
    expect(trackSummary(days, { currentStreak: 0, longestStreak: 3 })).toEqual({
      activeDays: 3,
      prompts: 12,
      agentMinutes: 70,
      agentsOnlyDays: 1,
      busiest: days[2]!.date,
      text:
        "3 active days in the last 365. 12 prompts and 70 agent minutes. " +
        "Agents worked without a prompt on 1 day. Busiest day: Mon, 9 Mar 2026. " +
        "No current streak, longest 3 days.",
    });
  });

  test("an empty year says so", () => {
    expect(
      trackSummary(trackDays([], today), { currentStreak: 0, longestStreak: 0 })
        .text,
    ).toBe("No activity in the last 365 days.");
  });
});
