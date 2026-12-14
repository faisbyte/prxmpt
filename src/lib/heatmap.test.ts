import { describe, expect, test } from "vitest";

import { buildWeeks, monthLabels } from "./heatmap";

// 2026-03-10 is a Tuesday.
const TODAY = "2026-03-10";

describe("buildWeeks", () => {
  const weeks = buildWeeks(TODAY);

  test("has 53 columns of 7 days, Sunday first", () => {
    expect(weeks).toHaveLength(53);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]![0]).toBe("2025-03-09"); // a Sunday
  });

  test("ends with today's week; days after today are empty", () => {
    const last = weeks.at(-1)!;
    expect(last.slice(0, 3)).toEqual([
      "2026-03-08",
      "2026-03-09",
      "2026-03-10",
    ]);
    expect(last.slice(3)).toEqual([null, null, null, null]);
  });

  test("covers at least the last 365 days, in order, without gaps", () => {
    const days = weeks.flat().filter((d): d is string => d !== null);
    expect(days.length).toBeGreaterThanOrEqual(365);
    expect(days).toEqual([...days].sort());
    expect(new Set(days).size).toBe(days.length);
  });

  test("a Saturday today fills its column", () => {
    expect(
      buildWeeks("2026-03-14")
        .at(-1)!
        .every((d) => d !== null),
    ).toBe(true);
  });
});

describe("monthLabels", () => {
  test("labels the first column of each month, skipping a partial first month", () => {
    const labels = monthLabels(buildWeeks(TODAY));
    expect(labels[0]).toEqual({ column: 4, label: "Apr" });
    expect(labels.at(-1)).toEqual({ column: 51, label: "Mar" });
    expect(labels).toHaveLength(12);
  });
});
