"use client";

import { useMemo, useState } from "react";

import type { IsoDate } from "~/lib/dates";
import { longDate, plural, sourceTag } from "~/lib/format";
import {
  agentsOnly,
  describeDay,
  layoutTrack,
  streakRuns,
  trackDays,
  trackSummary,
  type Track,
  type TrackRow,
} from "~/lib/track";
import { trackPaths } from "~/lib/track-svg";

type SourceDay = {
  kind: string;
  prompts: number;
  sessions: number;
  activeMinutes: number;
  toolCalls: number;
};
type Day = { date: IsoDate; level: number; sources: SourceDay[] };

/** Room above a row for the playhead's head. */
const HEAD = 8;

/** One row of the Track: its bars, streak marks, playhead and month labels. */
function Row({
  track,
  row,
  index,
  delay,
}: {
  track: Track;
  row: TrackRow;
  index: number;
  delay: number;
}) {
  const p = useMemo(() => trackPaths({ ...track, rows: [row] }), [track, row]);
  const head = index >= row.from && index < row.to ? track.locate(index) : null;

  return (
    <div data-row={row.from}>
      <svg
        style={{ animationDelay: `${delay}ms` }}
        viewBox={`0 ${row.y - HEAD} ${track.width} ${track.rowHeight + HEAD}`}
        className="track-in block h-auto w-full overflow-visible"
        aria-hidden
      >
        <path d={p.axis} className="stroke-line-strong" fill="none" />
        <g>
          <path d={p.quiet} className="fill-quiet" />
          <path d={p.you} className="fill-you" />
          <path d={p.agents} className="fill-agents" />
          <path d={p.caps} className="fill-ink" />
          <path d={p.longest} className="fill-streak-longest" />
          <path d={p.current} className="fill-ink" />
        </g>
        {head && (
          <g data-playhead data-index={index} className="fill-ink stroke-ink">
            <path d={`M${head.x - 4} ${row.y - HEAD}h8l-4 5z`} stroke="none" />
            <path
              d={`M${head.x} ${row.y - HEAD + 4}V${row.bottom}`}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )}
      </svg>
      <div data-testid="months" className="relative h-6" aria-hidden>
        {row.months.map((m) => (
          <span
            key={m.x}
            className="absolute top-1 text-xs text-ink-3"
            style={{ left: `${(m.x / track.width) * 100}%` }}
          >
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Swatch({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-2.5 rounded-sm ${className}`}
    />
  );
}

function sourceLine(s: SourceDay) {
  return [
    s.sessions > 0 && plural(s.sessions, "session"),
    s.toolCalls > 0 && plural(s.toolCalls, "tool call"),
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * The Track, interactive: a slider over the year. Pointer, touch and keys move
 * the playhead; the readout under it shows the day. Wide screens get one long
 * row, phones get four rows of about three months.
 */
export function TrackView({
  today,
  days,
  label,
}: {
  today: IsoDate;
  days: Day[];
  label: string;
}) {
  const year = useMemo(() => trackDays(days, today), [days, today]);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const layouts = useMemo(
    () => ({
      wide: layoutTrack(year, { width: 1040, rowHeight: 168, rows: 1 }),
      narrow: layoutTrack(year, { width: 340, rowHeight: 104, rows: 4 }),
    }),
    [year],
  );
  const runs = useMemo(() => streakRuns(year), [year]);
  const summary = useMemo(
    () =>
      trackSummary(year, {
        currentStreak: runs.current?.length ?? 0,
        longestStreak: Math.max(
          runs.current?.length ?? 0,
          runs.longest?.length ?? 0,
        ),
      }),
    [year, runs],
  );

  const last = year.length - 1;
  const [index, setIndex] = useState(last);
  const day = year[index]!;
  const sources = (byDate.get(day.date)?.sources ?? []).filter(
    (s) => s.prompts + s.activeMinutes + s.sessions + s.toolCalls > 0,
  );
  const move = (to: number) => setIndex(Math.max(0, Math.min(last, to)));

  /** Moves the playhead to the day under a pointer. */
  const scrub = (e: React.PointerEvent) => {
    const rowEl = (e.target as Element).closest<HTMLElement>("[data-row]");
    const stack = rowEl?.closest<HTMLElement>("[data-variant]");
    if (!rowEl || !stack) return;
    const track =
      layouts[stack.dataset.variant === "narrow" ? "narrow" : "wide"];
    const row = track.rows.find((r) => String(r.from) === rowEl.dataset.row);
    const box = rowEl.getBoundingClientRect();
    if (!row || box.width === 0) return;
    const x = ((e.clientX - box.left) / box.width) * track.width;
    move(track.indexAt(x, row.y + 1));
  };

  const keys: Record<string, number> = {
    ArrowLeft: index - 1,
    ArrowDown: index - 1,
    ArrowRight: index + 1,
    ArrowUp: index + 1,
    PageDown: index - 7,
    PageUp: index + 7,
    Home: 0,
    End: last,
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="sr-only">{summary.text}</p>

      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={describeDay(day)}
        className="cursor-crosshair touch-pan-y rounded-lg outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-accent"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          scrub(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse" || e.buttons > 0) scrub(e);
        }}
        onKeyDown={(e) => {
          const to = keys[e.key];
          if (to === undefined) return;
          e.preventDefault();
          move(to);
        }}
      >
        <div data-variant="wide" className="hidden sm:block">
          {layouts.wide.rows.map((row) => (
            <Row
              key={row.from}
              track={layouts.wide}
              row={row}
              index={index}
              delay={0}
            />
          ))}
        </div>
        <div data-variant="narrow" className="flex flex-col gap-2 sm:hidden">
          {layouts.narrow.rows.map((row, i) => (
            <Row
              key={row.from}
              track={layouts.narrow}
              row={row}
              index={index}
              delay={i * 120}
            />
          ))}
        </div>
      </div>

      <div
        data-testid="day-readout"
        className="grid min-h-24 gap-x-8 gap-y-2 border-t border-line pt-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]"
      >
        <div>
          <p data-testid="readout-date" className="font-medium">
            {longDate(day.date)}
          </p>
          <p className="mt-1 text-sm text-ink-2">
            {agentsOnly(day)
              ? "Agents worked without a prompt"
              : day.you + day.agents === 0
                ? "No activity"
                : day.active
                  ? index === last
                    ? "Today"
                    : "Active day"
                  : "Under the active threshold"}
          </p>
        </div>
        {day.you + day.agents > 0 && (
          <div className="flex flex-col gap-2 text-sm">
            <p className="flex flex-wrap gap-x-6 gap-y-1 tabular-nums">
              <span className="inline-flex items-center gap-2">
                <Swatch className="bg-you" />
                {plural(day.you, "prompt")}
              </span>
              <span className="inline-flex items-center gap-2">
                <Swatch className="bg-agents" />
                {plural(day.agents, "agent minute")}
              </span>
            </p>
            <ul className="flex flex-col gap-1 text-ink-2">
              {sources.map((s) => (
                <li key={s.kind} className="flex flex-wrap gap-x-3">
                  <span className="font-mono text-xs leading-5 text-ink">
                    {sourceTag(s.kind)}
                  </span>
                  <span className="tabular-nums">{sourceLine(s)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <ul
        aria-label="Legend"
        className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-ink-2"
      >
        <li className="inline-flex items-center gap-2">
          <Swatch className="bg-you" />
          You, prompts
        </li>
        <li className="inline-flex items-center gap-2">
          <Swatch className="bg-agents" />
          Agents, active minutes
        </li>
        <li className="inline-flex items-center gap-2">
          <Swatch className="bg-quiet" />
          Under the threshold
        </li>
        {runs.current && (
          <li className="inline-flex items-center gap-2">
            <span aria-hidden className="h-[3px] w-4 bg-ink" />
            Current streak, {plural(runs.current.length, "day")}
          </li>
        )}
        {runs.longest && (
          <li className="inline-flex items-center gap-2">
            <span aria-hidden className="h-[3px] w-4 bg-streak-longest" />
            Longest this year, {plural(runs.longest.length, "day")}
          </li>
        )}
      </ul>
    </div>
  );
}
