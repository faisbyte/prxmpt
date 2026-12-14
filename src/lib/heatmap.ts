import { addDays, type IsoDate } from "./dates";

const WEEKS = 53;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const weekday = (date: IsoDate) => new Date(`${date}T00:00:00Z`).getUTCDay();

/**
 * The heatmap grid: 53 week columns, Sunday to Saturday, ending with the week
 * that contains `today`. Days after today are null.
 */
export function buildWeeks(today: IsoDate): (IsoDate | null)[][] {
  const start = addDays(today, -weekday(today) - (WEEKS - 1) * 7);
  return Array.from({ length: WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(start, w * 7 + d);
      return date <= today ? date : null;
    }),
  );
}

/** A label above each column whose Sunday is the first Sunday of a month. */
export function monthLabels(
  weeks: (IsoDate | null)[][],
): { column: number; label: string }[] {
  return weeks.flatMap((week, column) => {
    const sunday = week[0];
    if (!sunday || Number(sunday.slice(8)) > 7) return [];
    return [{ column, label: MONTHS[Number(sunday.slice(5, 7)) - 1]! }];
  });
}
