import { describe, expect, test } from "vitest";

import { emptySignals } from "./score";
import { scoreUser } from "./score-user";

const TODAY = "2026-03-10";

describe("scoreUser", () => {
  test("sums sources for a day before applying caps", () => {
    const { days } = scoreUser(
      [
        {
          localDate: TODAY,
          signals: { ...emptySignals(), agent_active_min: 300 },
        },
        {
          localDate: TODAY,
          signals: { ...emptySignals(), agent_active_min: 300 },
        },
      ],
      TODAY,
    );
    expect(days).toHaveLength(1);
    expect(days[0]!.points).toBeCloseTo(480 * 0.2);
  });

  test("reports streaks, active days and last active date", () => {
    const rows = ["2026-03-08", "2026-03-09", "2026-03-10"].map(
      (localDate) => ({
        localDate,
        signals: { ...emptySignals(), prompts_substantive: 5 },
      }),
    );
    rows.push({
      localDate: "2026-03-01",
      signals: { ...emptySignals(), prompts_short: 1 },
    });

    const { stats } = scoreUser(rows, TODAY);

    expect(stats).toMatchObject({
      currentStreak: 3,
      longestStreak: 3,
      activeDays365: 3,
      lastActiveDate: "2026-03-10",
    });
  });

  test("days older than 365 days don't set the level cutoffs", () => {
    const big = { ...emptySignals(), prompts_substantive: 500 };
    const small = { ...emptySignals(), prompts_substantive: 5 };
    const { days } = scoreUser(
      [
        { localDate: "2025-01-01", signals: big },
        { localDate: "2026-03-09", signals: small },
        { localDate: "2026-03-10", signals: small },
      ],
      TODAY,
    );
    const recent = days.filter((d) => d.localDate >= "2026-03-09");
    expect(recent.map((d) => d.level)).toEqual([4, 4]);
  });

  test("days below the activity threshold are level 0 and not counted", () => {
    const { days, stats } = scoreUser(
      [{ localDate: TODAY, signals: { ...emptySignals(), prompts_short: 4 } }],
      TODAY,
    );
    expect(days[0]!.level).toBe(0);
    expect(stats.activeDays365).toBe(0);
    expect(stats.lastActiveDate).toBeNull();
  });
});
