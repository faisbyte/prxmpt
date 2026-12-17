"use client";

import { useMemo, useState } from "react";

import type { IsoDate } from "~/lib/dates";
import { longDate, plural, sourceTag } from "~/lib/format";
import { layoutSpine, overviewPaths, SPAN } from "~/lib/spine";
import { describeDay, MONTHS, streakRuns, trackDays } from "~/lib/track";

import { dayStatus, type YearDay } from "./year-scroll";

const percent = (n: number) => `${Math.round(n * 1e4) / 100}%`;

/** One half of the overview. `you` is the same drawing, mirrored. */
function Half({
  side,
  paths,
}: {
  side: "you" | "agents";
  paths: ReturnType<typeof overviewPaths>;
}) {
  return (
    <svg
      viewBox={`0 0 ${paths.width} ${SPAN}`}
      preserveAspectRatio="none"
      className={`absolute left-0 h-[calc(50%-4px)] w-full max-sm:[shape-rendering:crispEdges] ${
        side === "you" ? "top-0 -scale-y-100" : "bottom-0"
      }`}
      aria-hidden
    >
      {/* A day is under a pixel wide on a phone, which draws as a faded line.
          The outline, and snapping to whole pixels, keep it solid. */}
      <path
        d={paths.quiet[side]}
        vectorEffect="non-scaling-stroke"
        className="fill-quiet stroke-quiet sm:stroke-none"
      />
      <path
        d={paths[side]}
        vectorEffect="non-scaling-stroke"
        className={`sm:stroke-none ${side === "you" ? "fill-you stroke-you" : "fill-agents stroke-agents"}`}
      />
      <path d={paths.caps[side]} className="fill-ink" />
    </svg>
  );
}

/**
 * The whole year at once, on its side: today on the right, prompts up and
 * agent minutes down. It is a slider with its own readout, and can open the
 * chosen day in the long year below.
 */
export function YearOverview({
  today,
  days,
  label,
  onOpen,
}: {
  today: IsoDate;
  days: YearDay[];
  label: string;
  onOpen: (index: number) => void;
}) {
  const year = useMemo(() => trackDays(days, today), [days, today]);
  const paths = useMemo(() => overviewPaths(year), [year]);
  const runs = useMemo(() => streakRuns(year), [year]);
  /** The oldest day the long year shows; a new year shows only recent ones. */
  const from = useMemo(() => layoutSpine(year).from, [year]);
  const last = year.length - 1;
  const [index, setIndex] = useState(last);
  const day = year[index]!;
  const status = dayStatus(year, index);
  const sources = (days.find((d) => d.date === day.date)?.sources ?? []).filter(
    (s) => s.prompts + s.activeMinutes + s.sessions + s.toolCalls > 0,
  );
  const move = (to: number) => setIndex(Math.max(0, Math.min(last, to)));

  const scrub = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    move(Math.floor(((e.clientX - box.left) / box.width) * year.length));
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
    <div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={describeDay(day)}
        className="relative h-44 cursor-crosshair touch-pan-y select-none focus-visible:outline-2 focus-visible:outline-offset-6 focus-visible:outline-accent lg:h-[clamp(12rem,30svh,20rem)]"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          scrub(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse" || e.buttons > 0) scrub(e);
        }}
        onKeyDown={(e) => {
          const to = keys[e.key];
          if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
          e.preventDefault();
          move(to);
        }}
      >
        <Half side="you" paths={paths} />
        <Half side="agents" paths={paths} />
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-ink" />
        {(["longest", "current"] as const).map((kind) => {
          const run = runs[kind];
          return (
            run && (
              <span
                key={kind}
                aria-hidden
                data-streak={kind}
                className={`absolute top-1/2 -mt-0.5 h-[5px] ${kind === "current" ? "bg-ink" : "bg-streak-longest"}`}
                style={{
                  left: percent(run.from / year.length),
                  width: percent(run.length / year.length),
                }}
              />
            )
          );
        })}
        <span
          aria-hidden
          className="absolute -inset-y-3 -ml-px w-[3px] border-y-12 border-ink"
          style={{ left: percent((index + 0.5) / year.length) }}
        >
          <span className="absolute inset-y-0 left-px w-px bg-ink" />
        </span>
      </div>

      <div
        aria-hidden
        data-testid="months"
        className="relative mt-3 h-4 text-xs leading-none text-ink-3"
      >
        {year.map((d, i) =>
          d.date.endsWith("-01") && i < year.length - 10 ? (
            <span
              key={d.date}
              className={`absolute ${Number(d.date.slice(5, 7)) % 2 ? "" : "max-sm:hidden"}`}
              style={{ left: percent(i / year.length) }}
            >
              {MONTHS[Number(d.date.slice(5, 7)) - 1]}
            </span>
          ) : null,
        )}
      </div>

      <div
        data-testid="overview-readout"
        className="mt-5 flex min-h-32 flex-col gap-x-8 gap-y-1 text-lg lg:min-h-18 lg:flex-row lg:flex-wrap lg:items-baseline"
      >
        <p
          data-testid="readout-date"
          className="font-semibold tracking-tight lg:w-44"
        >
          {longDate(day.date)}
        </p>
        {day.you + day.agents > 0 && (
          <p className="flex gap-x-6">
            <span className="inline-flex items-baseline gap-2 whitespace-nowrap">
              <span aria-hidden className="size-3 bg-you" />
              {plural(day.you, "prompt")}
            </span>
            <span className="inline-flex items-baseline gap-2 whitespace-nowrap">
              <span aria-hidden className="size-3 bg-agents" />
              {plural(day.agents, "agent minute")}
            </span>
          </p>
        )}
        <p className="text-ink-2">
          {[
            status.kind,
            status.streak,
            sources.length > 0 &&
              `from ${sources.map((s) => sourceTag(s.kind)).join(" and ")}`,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
        {days.length > 0 && index >= from && (
          <button
            type="button"
            className="cursor-pointer self-start font-medium link lg:ml-auto lg:self-auto"
            onClick={() => onOpen(index)}
          >
            Go to this day
          </button>
        )}
      </div>
    </div>
  );
}
