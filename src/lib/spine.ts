// The spine: a year running down the page. Today is at the top, your prompts
// grow to the left of the centre line and agent minutes to the right, one row
// per day. Pure geometry, so the page only has to move a line over it.

import { plural } from "./format";
import {
  agentsOnly,
  MONTHS,
  signalScale,
  streakRuns,
  type Run,
  type TrackDay,
} from "./track";

/** Bar lengths in paths are out of this many units; the page stretches them. */
export const SPAN = 1000;

/** The fewest days shown, so a new year still has a line to fill. */
const MIN_DAYS = 14;
/** Anything above zero is drawn at least this long, as a share of the side. */
const MIN_BAR = 0.008;
/** A clipped bar ends in a cap this long, in units. */
const CAP = 14;
/** Month labels closer than this many pixels would touch. */
const MONTH_GAP = 24;
/** Room one note needs before the next, in pixels. */
export const NOTE_GAP = 150;

const round = (v: number) => Math.round(v * 100) / 100;
const rect = (x: number, y: number, w: number, h: number) =>
  `M${round(x)} ${round(y)}h${round(w)}v${round(h)}h${round(-w)}z`;

/** Pixels per day: short histories get thick bars, a full year fits 2555px. */
const pitchFor = (count: number) =>
  count <= 21 ? 30 : count <= 60 ? 16 : count <= 150 ? 10 : 7;

export type SpineBar = {
  index: number;
  y: number;
  /** Lengths from 0 to 1. */
  you: number;
  agents: number;
  youClipped: boolean;
  agentsClipped: boolean;
  tone: "active" | "quiet";
};

/** Every day's bars, by index into `days`. */
function barsOf(days: TrackDay[]) {
  const you = signalScale(days.map((d) => d.you));
  const agents = signalScale(days.map((d) => d.agents));
  const length = (h: number) => (h > 0 ? Math.max(MIN_BAR, h) : 0);
  return days.map((d, index) => {
    const a = you(d.you);
    const b = agents(d.agents);
    return {
      index,
      you: length(a.h),
      agents: length(b.h),
      youClipped: a.clipped,
      agentsClipped: b.clipped,
      tone: d.active ? ("active" as const) : ("quiet" as const),
    };
  });
}

export function layoutSpine(days: TrackDay[]) {
  const last = days.length - 1;
  const first = days.findIndex((d) => d.you + d.agents > 0);
  const count = Math.min(
    days.length,
    Math.max(MIN_DAYS, first < 0 ? 0 : days.length - first),
  );
  const from = days.length - count;
  const pitch = pitchFor(count);
  const yOf = (index: number) => (last - index) * pitch;

  const bars: SpineBar[] = barsOf(days)
    .slice(from)
    .reverse()
    .map((b) => ({ ...b, y: yOf(b.index) }));

  const months: { y: number; label: string }[] = [];
  for (let i = last; i >= from; i--) {
    const month = days[i]!.date.slice(5, 7);
    if (i < last && days[i + 1]!.date.slice(5, 7) === month) continue;
    const y = yOf(i);
    // The newest month can be a sliver; its label gives way to the next one.
    if (months.length > 0 && y - months.at(-1)!.y < MONTH_GAP) months.pop();
    months.push({ y, label: MONTHS[Number(month) - 1]! });
  }

  const runs = streakRuns(days);
  const streaks = (["current", "longest"] as const).flatMap((kind) => {
    const run = runs[kind];
    if (!run) return [];
    return [
      { kind, y: yOf(run.to), height: run.length * pitch, length: run.length },
    ];
  });

  return {
    from,
    count,
    pitch,
    height: count * pitch,
    bars,
    months,
    streaks,
    /** The top of a day's row. */
    yOf,
    /** The day whose row is nearest to `y`, clamped to the days shown. */
    indexAt: (y: number) =>
      Math.min(last, Math.max(from, last - Math.round(y / pitch))),
  };
}

export type Spine = ReturnType<typeof layoutSpine>;

/**
 * One path per kind of mark. Both sides start at x = 0 on the spine and run to
 * SPAN; the left side is drawn mirrored.
 */
export function spinePaths({ bars, pitch }: Spine) {
  const gap = pitch > 12 ? Math.round(pitch * 0.2) : 2;
  const out = {
    you: "",
    agents: "",
    quiet: { you: "", agents: "" },
    caps: { you: "", agents: "" },
  };
  for (const b of bars) {
    const y = b.y + gap / 2;
    const h = pitch - gap;
    for (const side of ["you", "agents"] as const) {
      if (b[side] === 0) continue;
      const path = rect(0, y, b[side] * SPAN, h);
      if (b.tone === "active") out[side] += path;
      else out.quiet[side] += path;
      if (b[`${side}Clipped`]) out.caps[side] += rect(SPAN - CAP, y, CAP, h);
    }
  }
  return out;
}

/** Units per day in the overview. */
const SLOT = 4;

/**
 * The same year turned on its side: oldest on the left, your prompts up and
 * agent minutes down. Both halves start at y = 0 on the line.
 */
export function overviewPaths(days: TrackDay[]) {
  const out = {
    width: days.length * SLOT,
    you: "",
    agents: "",
    quiet: { you: "", agents: "" },
    caps: { you: "", agents: "" },
  };
  for (const b of barsOf(days)) {
    const x = b.index * SLOT + 0.5;
    for (const side of ["you", "agents"] as const) {
      if (b[side] === 0) continue;
      const path = rect(x, 0, SLOT - 1, b[side] * SPAN);
      if (b.tone === "active") out[side] += path;
      else out.quiet[side] += path;
      if (b[`${side}Clipped`])
        out.caps[side] += rect(x, SPAN - CAP, SLOT - 1, CAP);
    }
  }
  return out;
}

/**
 * The overview at a fixed size in pixels, for pictures that can't stretch a
 * path: the README badge and the share image. `channel` is the room on each
 * side of the line, where streaks are drawn.
 */
export function overviewMarks(
  days: TrackDay[],
  {
    width,
    half,
    channel,
    streak,
    cap,
    runs = streakRuns(days),
  }: {
    width: number;
    half: number;
    channel: number;
    /** Thickness of a streak mark. */
    streak: number;
    /** Length of the cap on a clipped bar. */
    cap: number;
    /** Streaks by index into `days`; computed from them unless given. */
    runs?: ReturnType<typeof streakRuns>;
  },
) {
  const slot = width / days.length;
  const mid = half + channel;
  const out = { you: "", agents: "", quiet: "", caps: "" };
  for (const b of barsOf(days)) {
    const x = (b.index + 0.125) * slot;
    const w = slot * 0.75;
    const you = b.you * half;
    const agents = b.agents * half;
    const active = b.tone === "active";
    if (you > 0) out[active ? "you" : "quiet"] += rect(x, half - you, w, you);
    if (agents > 0)
      out[active ? "agents" : "quiet"] += rect(x, mid + channel, w, agents);
    if (b.youClipped) out.caps += rect(x, 0, w, cap);
    if (b.agentsClipped)
      out.caps += rect(x, mid + channel + half - cap, w, cap);
  }
  const run = (r: Run | null) =>
    r
      ? rect(
          r.from * slot,
          mid - streak / 2,
          (r.to - r.from + 1) * slot,
          streak,
        )
      : "";
  return {
    ...out,
    axis: `M0 ${round(mid)}H${round(width)}`,
    current: run(runs.current),
    longest: run(runs.longest),
    mid,
    height: mid * 2,
    /** The middle of the last day. */
    now: round((days.length - 0.5) * slot),
  };
}

/** Where a day falls in its run of active days, or null outside a streak. */
export function streakDay(days: TrackDay[], index: number) {
  if (!days[index]?.active) return null;
  let from = index;
  let to = index;
  while (days[from - 1]?.active) from--;
  while (days[to + 1]?.active) to++;
  const length = to - from + 1;
  return length < 2 ? null : { day: index - from + 1, length };
}

export type YearNote = {
  kind:
    | "today"
    | "current"
    | "longest"
    | "busiest"
    | "prompts"
    | "alone"
    | "quiet"
    | "off";
  index: number;
  title: string;
  detail: string;
};

/** "23 Sep": the year is clear from where the note sits. */
const dayMonth = (d: TrackDay) =>
  `${Number(d.date.slice(8))} ${MONTHS[Number(d.date.slice(5, 7)) - 1]}`;

const WEEKDAYS =
  "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
const weekday = (d: TrackDay) =>
  WEEKDAYS[new Date(`${d.date}T00:00:00Z`).getUTCDay()]!;

const counts = (d: TrackDay) =>
  [
    d.you > 0 && plural(d.you, "prompt"),
    d.agents > 0 && plural(d.agents, "agent minute"),
  ]
    .filter(Boolean)
    .join(" and ");

/**
 * Short facts about real days, newest first. Together they explain how to
 * read the year. A note that would touch a more important one is left out.
 */
export function yearNotes(days: TrackDay[], spine: Spine): YearNote[] {
  const last = days.length - 1;
  if (!days.some((d) => d.you + d.agents > 0)) return [];
  const notes: YearNote[] = [];
  const fits = (index: number) =>
    index >= spine.from &&
    notes.every(
      (n) => Math.abs(spine.yOf(n.index) - spine.yOf(index)) >= NOTE_GAP,
    );
  const add = (note: YearNote) => {
    if (fits(note.index)) notes.push(note);
  };

  add({
    kind: "today",
    index: last,
    title: "Today",
    detail:
      "Each row is one day. Prompts grow to the left, agent minutes to the right.",
  });

  const { current, longest } = streakRuns(days);
  if (current && current.length > 1) {
    add({
      kind: "current",
      index: current.from,
      title: "The current streak starts here",
      detail: `${current.length} active days in a row. The centre line is thick while a streak runs.`,
    });
  }
  if (longest && longest.length > 1) {
    add({
      kind: "longest",
      index: fits(longest.to) ? longest.to : longest.from,
      title: "Longest streak this year",
      detail: `${longest.length} days, from ${dayMonth(days[longest.from]!)} to ${dayMonth(days[longest.to]!)}.`,
    });
  }

  // The busiest day by drawn length, so it is the one that looks busiest.
  const size = (b: SpineBar) => b.you + b.agents;
  const top = spine.bars.reduce((a, b) => (size(b) > size(a) ? b : a));
  add({
    kind: "busiest",
    index: top.index,
    title: "The busiest day",
    detail: `${counts(days[top.index]!)}.${
      top.youClipped || top.agentsClipped
        ? " Off the scale, so the bar stops at a black cap."
        : ""
    }`,
  });

  const matching = (match: (d: TrackDay, i: number) => boolean) =>
    days.flatMap((d, i) => (match(d, i) && fits(i) ? [i] : []));

  const alone = matching((d) => agentsOnly(d) && d.active)[0];
  if (alone !== undefined) {
    add({
      kind: "alone",
      index: alone,
      title: "The agents worked alone",
      detail: `The first time this year. No prompts that ${weekday(days[alone]!)}, and ${plural(days[alone]!.agents, "agent minute")}.`,
    });
  }

  // Any quiet day makes the point, so take the one with the most room.
  const room = (i: number) =>
    Math.min(...notes.map((n) => Math.abs(n.index - i)));
  const roomiest = (found: number[]) =>
    found.reduce<number | undefined>(
      (a, b) => (a === undefined || room(b) > room(a) ? b : a),
      undefined,
    );

  const quiet = roomiest(matching((d) => !d.active && d.you + d.agents > 0));
  const off = roomiest(
    matching(
      (d, i) => !d.active && d.you + d.agents === 0 && !!days[i - 1]?.active,
    ),
  );
  if (quiet !== undefined) {
    add({
      kind: "quiet",
      index: quiet,
      title: "Too quiet to count",
      detail: `${counts(days[quiet]!)}. Days under the threshold are grey and end a streak.`,
    });
  } else if (off !== undefined) {
    add({
      kind: "off",
      index: off,
      title: "A day off",
      detail: "No bars, and the streak before it ended.",
    });
  }

  const most = days.reduce((a, d, i) => (d.you > days[a]!.you ? i : a), 0);
  if (days[most]!.you > 0 && most !== top.index) {
    add({
      kind: "prompts",
      index: most,
      title: "Most prompts in a day",
      detail: `${plural(days[most]!.you, "prompt")} that ${weekday(days[most]!)}.`,
    });
  }

  return notes.sort((a, b) => b.index - a.index);
}
