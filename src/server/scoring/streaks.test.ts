import { describe, expect, test } from "vitest";

import { computeStreaks, currentStreakAsOf } from "./streaks";

describe("computeStreaks", () => {
  test("no active days means no streaks", () => {
    expect(computeStreaks([], "2026-03-10")).toEqual({
      current: 0,
      longest: 0,
    });
  });

  test("counts back from today when today is active", () => {
    const days = ["2026-03-08", "2026-03-09", "2026-03-10"];
    expect(computeStreaks(days, "2026-03-10").current).toBe(3);
  });

  test("a streak ending yesterday is still current", () => {
    const days = ["2026-03-08", "2026-03-09"];
    expect(computeStreaks(days, "2026-03-10").current).toBe(2);
  });

  test("a streak ending two days ago is broken", () => {
    const days = ["2026-03-07", "2026-03-08"];
    expect(computeStreaks(days, "2026-03-10")).toEqual({
      current: 0,
      longest: 2,
    });
  });

  test("longest is the longest run, across month boundaries", () => {
    const days = [
      "2026-01-30",
      "2026-01-31",
      "2026-02-01",
      "2026-02-02",
      "2026-02-10",
      "2026-03-10",
    ];
    expect(computeStreaks(days, "2026-03-10")).toEqual({
      current: 1,
      longest: 4,
    });
  });

  test("input order and duplicates don't matter", () => {
    const days = ["2026-03-10", "2026-03-09", "2026-03-10"];
    expect(computeStreaks(days, "2026-03-10")).toEqual({
      current: 2,
      longest: 2,
    });
  });
});

describe("currentStreakAsOf", () => {
  const stats = { currentStreak: 5, lastActiveDate: "2026-03-10" };

  test("keeps the stored streak through the next day", () => {
    expect(currentStreakAsOf(stats, "2026-03-10")).toBe(5);
    expect(currentStreakAsOf(stats, "2026-03-11")).toBe(5);
  });

  test("drops to zero once a whole day has passed without activity", () => {
    expect(currentStreakAsOf(stats, "2026-03-12")).toBe(0);
  });

  test("is zero with no activity at all", () => {
    expect(
      currentStreakAsOf(
        { currentStreak: 0, lastActiveDate: null },
        "2026-03-12",
      ),
    ).toBe(0);
  });
});
