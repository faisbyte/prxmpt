import { describe, expect, test } from "vitest";

import { addDays } from "./dates";
import {
  layoutSpine,
  NOTE_GAP,
  overviewMarks,
  overviewPaths,
  spinePaths,
  streakDay,
  yearNotes,
} from "./spine";
import { YEAR, type TrackDay } from "./track";

const today = "2026-03-10";

/** A year of empty days, with some filled in by days before today. */
function year(filled: Record<number, Partial<TrackDay>> = {}): TrackDay[] {
  return Array.from({ length: YEAR }, (_, i) => {
    const ago = YEAR - 1 - i;
    return {
      date: addDays(today, -ago),
      you: 0,
      agents: 0,
      active: false,
      ...filled[ago],
    };
  });
}
const busy = { you: 10, agents: 100, active: true };
const full = () =>
  year(Object.fromEntries(Array.from({ length: YEAR }, (_, i) => [i, busy])));

describe("layoutSpine", () => {
  test("a full year runs down the page with today at the top", () => {
    const s = layoutSpine(full());
    expect(s.count).toBe(365);
    expect(s.height).toBe(365 * s.pitch);
    expect(s.height).toBeGreaterThanOrEqual(2200);
    expect(s.height).toBeLessThanOrEqual(2900);
    expect(s.yOf(364)).toBe(0);
    expect(s.yOf(363)).toBe(s.pitch);
    expect(s.yOf(0)).toBe(s.height - s.pitch);
  });

  test("the day under the line is the nearest one, clamped to the year", () => {
    const s = layoutSpine(full());
    for (const i of [0, 1, 180, 363, 364]) expect(s.indexAt(s.yOf(i))).toBe(i);
    expect(s.indexAt(s.yOf(200) + s.pitch * 0.4)).toBe(200);
    expect(s.indexAt(s.yOf(200) + s.pitch * 0.6)).toBe(199);
    expect(s.indexAt(-500)).toBe(364);
    expect(s.indexAt(99_999)).toBe(0);
  });

  test("a new year shows only its recent days, drawn larger", () => {
    const s = layoutSpine(year({ 0: busy, 1: busy }));
    expect(s.count).toBeLessThan(30);
    expect(s.pitch).toBeGreaterThan(layoutSpine(full()).pitch);
    expect(s.yOf(364)).toBe(0);
    expect(s.indexAt(99_999)).toBe(365 - s.count);
  });

  test("bar lengths are relative to the year and clip far outliers", () => {
    const filled: Record<number, Partial<TrackDay>> = {};
    for (let i = 0; i < 100; i++) filled[i] = { you: 25, active: true };
    filled[50] = { you: 10_000, active: true };
    filled[10] = { you: 12, active: false };
    const { bars } = layoutSpine(year(filled));
    const at = (ago: number) => bars.find((b) => b.index === 364 - ago)!;
    expect(at(50)).toMatchObject({ you: 1, youClipped: true });
    expect(at(0).you).toBeCloseTo(Math.sqrt(0.5));
    expect(at(0).youClipped).toBe(false);
    expect(at(10).tone).toBe("quiet");
    expect(at(0).agents).toBe(0);
  });

  test("a month is labelled at its newest day, and labels never touch", () => {
    const s = layoutSpine(full());
    expect(s.months[0]).toEqual({ y: 0, label: "Mar" });
    expect(s.months[1]).toEqual({ y: 10 * s.pitch, label: "Feb" });
    const gaps = s.months.slice(1).map((m, i) => m.y - s.months[i]!.y);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(24);
  });

  test("streaks cover their days", () => {
    const s = layoutSpine(
      year({
        0: busy,
        1: busy,
        2: busy,
        40: busy,
        41: busy,
        42: busy,
        43: busy,
      }),
    );
    expect(s.streaks).toEqual([
      { kind: "current", y: 0, height: 3 * s.pitch, length: 3 },
      { kind: "longest", y: 40 * s.pitch, height: 4 * s.pitch, length: 4 },
    ]);
  });
});

describe("paths", () => {
  test("you grow left from the spine and agents grow right", () => {
    const s = layoutSpine(year({ 0: busy, 100: { agents: 25, active: true } }));
    const p = spinePaths(s);
    // Full length is 1000 units on each side.
    expect(p.you).toMatch(/^M0 [\d.]+h1000v/);
    expect(p.agents).toMatch(/^M0 [\d.]+h1000v[\d.]+h-1000zM0 [\d.]+h500v/);
    expect(p.quiet).toEqual({ you: "", agents: "" });
  });

  test("quiet days are kept apart from active ones", () => {
    const p = spinePaths(
      layoutSpine(year({ 0: { you: 1, agents: 1, active: false } })),
    );
    expect(p.you + p.agents).toBe("");
    expect(p.quiet.you).not.toBe("");
    expect(p.quiet.agents).not.toBe("");
  });

  test("the overview is the same year on its side, oldest on the left", () => {
    const p = overviewPaths(year({ 0: busy, 364: busy }));
    expect(p.width).toBe(365 * 4);
    const xs = [...p.you.matchAll(/M([\d.]+) /g)].map((m) => Number(m[1]));
    expect(xs).toHaveLength(2);
    expect(xs[0]).toBeLessThan(4);
    expect(xs[1]).toBeGreaterThan(364 * 4);
    expect(p.you + p.agents).not.toMatch(/NaN|\.\d{3}/);
  });
});

describe("overviewMarks", () => {
  const size = { width: 730, half: 100, channel: 3, streak: 4, cap: 2 };
  const boxes = (d: string) =>
    [...d.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)v([\d.]+)h-[\d.]+z/g)].map((m) =>
      m.slice(1).map(Number),
    ) as [number, number, number, number][];

  test("prompts stand on the line and agent minutes hang from it", () => {
    const m = overviewMarks(year({ 0: busy }), size);
    expect(m.mid).toBe(103);
    expect(m.height).toBe(206);
    const [[x, y, w, h]] = boxes(m.you) as [[number, number, number, number]];
    expect([y, h]).toEqual([0, 100]);
    expect(x).toBeGreaterThanOrEqual(728);
    expect(x + w).toBeLessThanOrEqual(730);
    expect(boxes(m.agents)[0]!.slice(1, 2)).toEqual([106]);
    expect(m.now).toBe(729);
  });

  test("streaks are drawn on the line, under the days they cover", () => {
    const m = overviewMarks(
      year({ 0: busy, 1: busy, 100: busy, 101: busy, 102: busy }),
      size,
    );
    expect(boxes(m.current)).toEqual([[726, 101, 4, 4]]);
    expect(boxes(m.longest)).toEqual([[524, 101, 6, 4]]);
  });

  test("days off the scale end in a cap, and quiet days stay apart", () => {
    const filled: Record<number, Partial<TrackDay>> = {
      50: { you: 1, agents: 0, active: false },
      200: { you: 5000, agents: 0, active: true },
    };
    for (let i = 0; i < 40; i++) filled[i] = busy;
    const m = overviewMarks(year(filled), size);
    expect(boxes(m.caps)).toHaveLength(1);
    expect(boxes(m.caps)[0]!.slice(1, 2)).toEqual([0]);
    expect(boxes(m.quiet)).toHaveLength(1);
  });

  test("an empty year is only the line", () => {
    const m = overviewMarks(year(), size);
    expect(m.axis).toBe("M0 103H730");
    expect(m.you + m.agents + m.quiet + m.caps + m.current + m.longest).toBe(
      "",
    );
  });
});

describe("streakDay", () => {
  const days = year({ 0: busy, 1: busy, 2: busy, 9: busy });
  test("counts from the start of the run", () => {
    expect(streakDay(days, 364)).toEqual({ day: 3, length: 3 });
    expect(streakDay(days, 362)).toEqual({ day: 1, length: 3 });
  });
  test("a day outside a run of two or more is not a streak", () => {
    expect(streakDay(days, 355)).toBeNull();
    expect(streakDay(days, 100)).toBeNull();
  });
});

describe("yearNotes", () => {
  const notesOf = (filled: Record<number, Partial<TrackDay>>) => {
    const days = year(filled);
    return { days, notes: yearNotes(days, layoutSpine(days)) };
  };

  test("each note points at a day the data says it should", () => {
    const filled: Record<number, Partial<TrackDay>> = {};
    for (let i = 0; i < 30; i++) filled[i] = busy;
    for (let i = 60; i < 110; i++) filled[i] = busy;
    filled[85] = { agents: 90, active: true };
    filled[130] = { you: 2, agents: 0, active: false };
    filled[275] = { you: 3, agents: 0, active: false };
    filled[350] = { agents: 70, active: true };
    filled[200] = { you: 40, agents: 400, active: true };
    const { days, notes } = notesOf(filled);
    const ago = Object.fromEntries(notes.map((n) => [n.kind, 364 - n.index]));
    expect(ago).toEqual({
      today: 0,
      current: 29,
      longest: 60,
      // The first time it happened, not the latest.
      alone: 350,
      // Of the two quiet days, the one with more room around it.
      quiet: 275,
      busiest: 200,
    });
    const text = (kind: string) => {
      const n = notes.find((x) => x.kind === kind)!;
      return `${n.title}. ${n.detail}`;
    };
    expect(text("current")).toContain("30 active days");
    expect(text("longest")).toContain("50 days");
    expect(text("alone")).toContain("70 agent minutes");
    expect(text("quiet")).toContain("3 prompts");
    expect(text("busiest")).toContain("40 prompts and 400 agent minutes");
    expect(days[notes[0]!.index]!.date).toBe(today);
  });

  test("notes are newest first and leave room for each other", () => {
    const { days, notes } = notesOf(
      Object.fromEntries(
        Array.from({ length: YEAR }, (_, i) => [
          i,
          i % 3 === 0 ? { agents: 50, active: i % 2 === 0 } : busy,
        ]),
      ),
    );
    const s = layoutSpine(days);
    const ys = notes.map((n) => s.yOf(n.index));
    ys.slice(1).forEach((y, i) =>
      expect(y - ys[i]!).toBeGreaterThanOrEqual(NOTE_GAP),
    );
  });

  test("without a quiet day, a day off explains what ends a streak", () => {
    const filled: Record<number, Partial<TrackDay>> = {};
    for (let i = 0; i < YEAR; i++)
      if (![50, 200, 240].includes(i)) filled[i] = busy;
    const { notes } = notesOf(filled);
    const off = notes.find((n) => n.kind === "off")!;
    const longest = notes.find((n) => n.kind === "longest")!;
    // The current streak's start takes day 49, so the longest streak is marked
    // at its first day instead, and only one day off has room.
    expect(364 - longest.index).toBe(199);
    expect(364 - off.index).toBe(240);
  });

  test("an empty year has no notes", () => {
    expect(notesOf({}).notes).toEqual([]);
  });
});
