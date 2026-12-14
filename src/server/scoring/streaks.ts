import { addDays, type IsoDate } from "~/lib/dates";

export function computeStreaks(
  activeDates: IsoDate[],
  today: IsoDate,
): { current: number; longest: number } {
  const active = new Set(activeDates);

  let longest = 0;
  for (const date of active) {
    if (active.has(addDays(date, -1))) continue; // not the start of a run
    let length = 1;
    while (active.has(addDays(date, length))) length++;
    longest = Math.max(longest, length);
  }

  let end = active.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (active.has(end)) {
    current++;
    end = addDays(end, -1);
  }

  return { current, longest };
}

/** The stored streak, or 0 if the user has gone a full day without activity since. */
export function currentStreakAsOf(
  stats: { currentStreak: number; lastActiveDate: IsoDate | null },
  today: IsoDate,
): number {
  if (stats.lastActiveDate === null) return 0;
  return stats.lastActiveDate >= addDays(today, -1) ? stats.currentStreak : 0;
}
