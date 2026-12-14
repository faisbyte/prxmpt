import { addDays, type IsoDate } from "~/lib/dates";

import { ACTIVE_POINTS_THRESHOLD, LEVEL_WINDOW_DAYS, SIGNALS } from "./config";
import {
  dailyPoints,
  dailyScore,
  emptySignals,
  levelCutoffs,
  levelFor,
  type DailySignals,
  type LevelCutoffs,
} from "./score";
import { computeStreaks } from "./streaks";

export type SourceDay = { localDate: IsoDate; signals: DailySignals };

export type ScoredDay = {
  localDate: IsoDate;
  points: number;
  score: number;
  level: number;
};

export type UserStats = {
  currentStreak: number;
  longestStreak: number;
  activeDays365: number;
  lastActiveDate: IsoDate | null;
  levelCutoffs: LevelCutoffs;
};

/** Scores every day in `rows` (one row per source per day) as of `today`. */
export function scoreUser(
  rows: SourceDay[],
  today: IsoDate,
): { days: ScoredDay[]; stats: UserStats } {
  const totals = new Map<IsoDate, DailySignals>();
  for (const row of rows) {
    const sum = totals.get(row.localDate) ?? emptySignals();
    for (const signal of SIGNALS) sum[signal] += row.signals[signal];
    totals.set(row.localDate, sum);
  }

  const windowStart = addDays(today, -(LEVEL_WINDOW_DAYS - 1));
  const pointsByDate = [...totals].map(([localDate, signals]) => ({
    localDate,
    points: dailyPoints(signals),
  }));

  const cutoffs = levelCutoffs(
    pointsByDate
      .filter(
        (d) =>
          d.localDate >= windowStart && d.points >= ACTIVE_POINTS_THRESHOLD,
      )
      .map((d) => dailyScore(d.points)),
  );

  const days = pointsByDate
    .map(({ localDate, points }) => ({
      localDate,
      points,
      score: dailyScore(points),
      level: levelFor(points, cutoffs),
    }))
    .sort((a, b) => a.localDate.localeCompare(b.localDate));

  const activeDates = days.filter((d) => d.level > 0).map((d) => d.localDate);
  const { current, longest } = computeStreaks(activeDates, today);

  return {
    days,
    stats: {
      currentStreak: current,
      longestStreak: longest,
      activeDays365: activeDates.filter((d) => d >= windowStart).length,
      lastActiveDate: activeDates.at(-1) ?? null,
      levelCutoffs: cutoffs,
    },
  };
}
