// The Track: a year as a mirrored waveform. Your prompts rise above the centre
// line, agent minutes hang below it, one slot per day. Everything here is pure
// so the profile, the badge and the share image draw from the same numbers.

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

/** Share of a slot a bar fills; the rest is the gap between days. */
const BAR_RATIO = 0.7;
/** Space under the waveform for streak marks. */
const STREAK_BAND = 10;
/** Height of a streak mark. */
export const STREAK_MARK = 3;
/** Gap between the centre line and the bars on either side of it. */
export const AXIS_GAP = 1;
/** Bars this short would vanish; anything non-zero is drawn at least this tall. */
const MIN_BAR = 1.5;

export type Bar = {
  index: number;
  date: IsoDate;
  x: number;
  width: number;
  /** Height above the centre line (prompts), in px. */
  up: number;
  /** Height below the centre line (agent minutes), in px. */
  down: number;
  upClipped: boolean;
  downClipped: boolean;
  tone: "active" | "quiet";
};

export type StreakMark = {
  kind: "current" | "longest";
  x1: number;
  x2: number;
  length: number;
  /** The run's final segment, where its label goes. */
  last: boolean;
};

export type TrackRow = {
  from: number;
  to: number;
  y: number;
  /** y of the centre line. */
  mid: number;
  /** y of the waveform's bottom edge, where the playhead ends. */
  bottom: number;
  /** Top of the streak marks, which are STREAK_MARK tall. */
  streakY: number;
  slot: number;
  bars: Bar[];
  months: { x: number; label: string }[];
  streaks: StreakMark[];
};

export function layoutTrack(
  days: TrackDay[],
  {
    width,
    rowHeight,
    rows,
    runs = streakRuns(days),
  }: {
    width: number;
    rowHeight: number;
    rows: number;
    /** Streaks by index into `days`; computed from them unless given. */
    runs?: ReturnType<typeof streakRuns>;
  },
) {
  const perRow = Math.ceil(days.length / rows);
  const wave = rowHeight - STREAK_BAND;
  const half = wave / 2 - AXIS_GAP;
  const upScale = signalScale(days.map((d) => d.you));
  const downScale = signalScale(days.map((d) => d.agents));
  const length = (v: number, h: number) =>
    v > 0 ? Math.max(MIN_BAR, h * half) : 0;

  const layoutRows: TrackRow[] = [];
  for (let r = 0, from = 0; from < days.length; r++, from += perRow) {
    const to = Math.min(days.length, from + perRow);
    const slot = width / perRow;
    const inset = (slot * (1 - BAR_RATIO)) / 2;
    const xOf = (i: number) => (i - from) * slot + inset;

    const bars = days.slice(from, to).map((d, j): Bar => {
      const up = upScale(d.you);
      const down = downScale(d.agents);
      return {
        index: from + j,
        date: d.date,
        x: xOf(from + j),
        width: slot * BAR_RATIO,
        up: length(d.you, up.h),
        down: length(d.agents, down.h),
        upClipped: up.clipped,
        downClipped: down.clipped,
        tone: d.active ? "active" : "quiet",
      };
    });

    const months = bars
      .filter((b) => b.date.endsWith("-01"))
      .map((b) => ({ x: b.x, label: MONTHS[Number(b.date.slice(5, 7)) - 1]! }));

    const streaks = (["current", "longest"] as const).flatMap((kind) => {
      const run = runs[kind];
      if (!run || run.to < from || run.from >= to) return [];
      const a = Math.max(run.from, from);
      const b = Math.min(run.to, to - 1);
      return [
        {
          kind,
          x1: xOf(a),
          x2: xOf(b) + slot * BAR_RATIO,
          length: run.length,
          last: run.to < to,
        },
      ];
    });

    const y = r * rowHeight;
    layoutRows.push({
      from,
      to,
      y,
      mid: y + wave / 2,
      bottom: y + wave,
      streakY: y + wave + (STREAK_BAND - STREAK_MARK) / 2,
      slot,
      bars,
      months,
      streaks,
    });
  }

  const clamp = (n: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, n));

  return {
    width,
    height: layoutRows.length * rowHeight,
    rowHeight,
    half,
    rows: layoutRows,
    /** The row and slot centre of day `index`. */
    locate(index: number) {
      const row = clamp(Math.floor(index / perRow), 0, layoutRows.length - 1);
      const { slot, from, y, mid } = layoutRows[row]!;
      return { row, x: (index - from + 0.5) * slot, y, mid };
    },
    /** The day under a point, clamped to the track. */
    indexAt(x: number, y: number) {
      const row =
        layoutRows[clamp(Math.floor(y / rowHeight), 0, layoutRows.length - 1)]!;
      return clamp(row.from + Math.floor(x / row.slot), row.from, row.to - 1);
    },
  };
}

export type Track = ReturnType<typeof layoutTrack>;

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
