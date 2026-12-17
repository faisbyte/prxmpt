// A year of days as the charts see it: counts, scales, streaks and text. All
// pure, so the pages, the badge and the share image draw from the same numbers.
// spine.ts turns these into shapes.

import { addDays, type IsoDate } from "./dates";
import { longDate, plural } from "./format";

export type TrackDay = {
  date: IsoDate;
  /** Prompts that day, across sources. */
  you: number;
  /** Agent active minutes that day, across sources. */
  agents: number;
  /** Over the scoring threshold (level 1 or more). */
  active: boolean;
};

type ProfileDay = {
  date: IsoDate;
  level: number;
  sources: { prompts: number; activeMinutes: number }[];
};

export const YEAR = 365;

/** Agents worked that day without a prompt from you. */
export const agentsOnly = (d: TrackDay) => d.you === 0 && d.agents > 0;

/** `length` consecutive days ending `today`, oldest first; gaps are empty days. */
export function trackDays<D extends ProfileDay>(
  days: D[],
  today: IsoDate,
  length = YEAR,
): TrackDay[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  return Array.from({ length }, (_, i) => {
    const date = addDays(today, i - length + 1);
    const day = byDate.get(date);
    return {
      date,
      you: day?.sources.reduce((n, s) => n + s.prompts, 0) ?? 0,
      agents: day?.sources.reduce((n, s) => n + s.activeMinutes, 0) ?? 0,
      active: (day?.level ?? 0) > 0,
    };
  });
}

/**
 * Maps a count to a height from 0 to 1 on a square-root scale. The reference
 * is twice the 95th percentile of the non-zero values, capped at their
 * maximum, so one enormous day is clipped instead of flattening the year.
 */
export function signalScale(values: number[]) {
  const nonZero = values.filter((v) => v > 0).sort((a, b) => a - b);
  const p95 = nonZero[Math.ceil(nonZero.length * 0.95) - 1] ?? 0;
  const ref = Math.min(nonZero.at(-1) ?? 0, p95 * 2);
  return (v: number) => {
    if (v <= 0) return { h: 0, clipped: false };
    if (v > ref) return { h: 1, clipped: true };
    return { h: Math.sqrt(v / ref), clipped: false };
  };
}

export type Run = { from: number; to: number; length: number };

/**
 * The current streak (a run of active days ending today, or yesterday while
 * today is still inactive) and the longest other run, by index into `days`.
 */
export function streakRuns(days: TrackDay[]): {
  current: Run | null;
  longest: Run | null;
} {
  const runs: Run[] = [];
  days.forEach((d, i) => {
    if (!d.active) return;
    const last = runs.at(-1);
    if (last && last.to === i - 1) {
      last.to = i;
      last.length++;
    } else runs.push({ from: i, to: i, length: 1 });
  });

  const end = days.length - 1;
  const tail = runs.at(-1);
  const current =
    tail && (tail.to === end || (tail.to === end - 1 && !days[end]?.active))
      ? tail
      : null;

  let longest: Run | null = null;
  for (const r of runs) if (!longest || r.length >= longest.length) longest = r;
  return { current, longest: longest === current ? null : longest };
}

/** Sums days into bins of `size`, counted back from the last day. */
export function binDays(days: TrackDay[], size: number): TrackDay[] {
  const bins: TrackDay[] = [];
  for (let end = days.length; end > 0; end -= size) {
    const slice = days.slice(Math.max(0, end - size), end);
    bins.unshift({
      date: slice[0]!.date,
      you: slice.reduce((n, d) => n + d.you, 0),
      agents: slice.reduce((n, d) => n + d.agents, 0),
      active: slice.some((d) => d.active),
    });
  }
  return bins;
}

export const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(
  " ",
);

/** One line for a day, used as the slider's value text and the readout. */
export function describeDay(d: TrackDay): string {
  const parts: string[] = [];
  if (d.you > 0) parts.push(plural(d.you, "prompt"));
  else if (d.agents > 0) parts.push("agents only");
  if (d.agents > 0) parts.push(plural(d.agents, "agent minute"));
  if (parts.length > 0 && !d.active) parts.push("under the active threshold");
  return `${longDate(d.date)}: ${parts.length > 0 ? parts.join(", ") : "no activity"}`;
}

/** Totals and a plain-text description of the year, for screen readers. */
export function trackSummary(
  days: TrackDay[],
  stats: { currentStreak: number; longestStreak: number },
) {
  const up = signalScale(days.map((d) => d.you));
  const down = signalScale(days.map((d) => d.agents));
  let busiest: TrackDay | null = null;
  let best = 0;
  for (const d of days) {
    const size = up(d.you).h + down(d.agents).h;
    if (size > best) [busiest, best] = [d, size];
  }

  const activeDays = days.filter((d) => d.active).length;
  const prompts = days.reduce((n, d) => n + d.you, 0);
  const agentMinutes = days.reduce((n, d) => n + d.agents, 0);
  const agentsOnlyDays = days.filter(agentsOnly).length;

  const text = busiest
    ? [
        `${plural(activeDays, "active day")} in the last ${YEAR}.`,
        `${plural(prompts, "prompt")} and ${plural(agentMinutes, "agent minute")}.`,
        `Agents worked without a prompt on ${plural(agentsOnlyDays, "day")}.`,
        `Busiest day: ${longDate(busiest.date)}.`,
        stats.currentStreak > 0
          ? `Current streak ${plural(stats.currentStreak, "day")}, longest ${plural(stats.longestStreak, "day")}.`
          : `No current streak, longest ${plural(stats.longestStreak, "day")}.`,
      ].join(" ")
    : `No activity in the last ${YEAR} days.`;

  return {
    activeDays,
    prompts,
    agentMinutes,
    agentsOnlyDays,
    busiest: busiest?.date ?? null,
    text,
  };
}
