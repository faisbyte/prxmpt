"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { addDays, type IsoDate } from "~/lib/dates";
import { longDate, plural, sourceTag } from "~/lib/format";
import { buildWeeks, monthLabels } from "~/lib/heatmap";
import type { RouterOutputs } from "~/trpc/react";

type Day = RouterOutputs["profile"]["byHandle"]["days"][number];

/** Legend swatch size; grid cells are fluid. */
const SWATCH = 12;
const LEVEL_FILL = [
  "bg-heat-0",
  "bg-heat-1",
  "bg-heat-2",
  "bg-heat-3",
  "bg-heat-4",
] as const;
const WEEKDAYS = ["", "Mon", "", "Wed", "", "Fri", ""];

function sourceSummary(s: Day["sources"][number]) {
  return [
    s.prompts && plural(s.prompts, "prompt"),
    s.sessions && plural(s.sessions, "session"),
    s.activeMinutes && `${s.activeMinutes.toLocaleString("en-US")} min active`,
    s.toolCalls && plural(s.toolCalls, "tool call"),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function Heatmap({ today, days }: { today: IsoDate; days: Day[] }) {
  const weeks = useMemo(() => buildWeeks(today), [today]);
  const months = useMemo(() => monthLabels(weeks), [weeks]);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const first = weeks[0]![0]!;

  const [active, setActive] = useState<{
    date: IsoDate;
    x: number;
    y: number;
    flip: boolean;
  } | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  // Start scrolled to the most recent weeks on narrow screens.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);

  /** Points the tooltip at a day's cell, measured against the outer wrapper. */
  const activate = (date: IsoDate) => {
    const cell = document.getElementById(`day-${date}`);
    const wrapper = wrapperRef.current;
    if (!cell || !wrapper) return;
    const c = cell.getBoundingClientRect();
    const w = wrapper.getBoundingClientRect();
    const x = c.left - w.left + c.width / 2;
    setActive({ date, x, y: c.top - w.top, flip: x > w.width - 160 });
  };

  const move = (by: number) => {
    const next = addDays(active?.date ?? today, by);
    if (next >= first && next <= today) activate(next);
  };

  const activeDay = active ? byDate.get(active.date) : undefined;

  return (
    <div ref={wrapperRef} className="relative">
      <div ref={scrollRef} className="overflow-x-auto pb-2" dir="ltr">
        {/* Cells are fluid squares: 53 equal columns that scale with the card. */}
        <div className="relative min-w-[480px] pl-8">
          <div className="relative h-5">
            {months.map(({ column, label }) => (
              <span
                key={column}
                className="absolute top-0 font-mono text-xs text-ink-3"
                style={{ left: `${(column / weeks.length) * 100}%` }}
              >
                {label}
              </span>
            ))}
          </div>
          <div
            ref={gridRef}
            role="grid"
            aria-label="Daily AI activity, last 365 days. Use arrow keys to move between days."
            aria-activedescendant={active ? `day-${active.date}` : undefined}
            tabIndex={0}
            className="flex flex-col gap-[3px] rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            onFocus={() => activate(active?.date ?? today)}
            onBlur={() => setActive(null)}
            onMouseLeave={() => {
              if (document.activeElement !== gridRef.current) setActive(null);
            }}
            onKeyDown={(e) => {
              const by = {
                ArrowLeft: -7,
                ArrowRight: 7,
                ArrowUp: -1,
                ArrowDown: 1,
              }[e.key];
              if (by === undefined) return;
              e.preventDefault();
              move(by);
            }}
          >
            {WEEKDAYS.map((weekday, row) => (
              <div
                key={row}
                role="row"
                className="relative grid gap-[3px]"
                style={{
                  gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
                }}
              >
                <span
                  aria-hidden
                  className="absolute top-1/2 -left-8 -translate-y-1/2 font-mono text-xs text-ink-3"
                >
                  {weekday}
                </span>
                {weeks.map((week, column) => {
                  const date = week[row];
                  if (!date) return <span key={`pad-${column}`} />;
                  const level = byDate.get(date)?.level ?? 0;
                  return (
                    <span
                      key={date}
                      id={`day-${date}`}
                      role="gridcell"
                      aria-selected={date === active?.date}
                      aria-label={`${longDate(date)}: level ${level} of 4`}
                      data-date={date}
                      data-level={level}
                      className={`${LEVEL_FILL[level]} aspect-square rounded-[3px] ${
                        date === active?.date
                          ? "outline-2 outline-offset-1 outline-ink"
                          : ""
                      }`}
                      onMouseEnter={() => activate(date)}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {active && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 w-max max-w-72 rounded-lg border border-line bg-card px-3 py-2 text-sm shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
          style={{
            left: active.x,
            top: active.y - 8,
            transform: `translate(${active.flip ? "-100%" : "-50%"}, -100%)`,
          }}
        >
          <p className="text-xs text-ink-3">{longDate(active.date)}</p>
          {activeDay && activeDay.sources.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-2">
              {activeDay.sources.map((s) => (
                <li key={s.kind}>
                  <p className="font-mono text-xs text-ink-3">
                    {sourceTag(s.kind)}
                  </p>
                  <p className="font-medium tabular-nums">{sourceSummary(s)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-ink-2">No activity</p>
          )}
        </div>
      )}
    </div>
  );
}

export function HeatmapLegend() {
  return (
    <div className="flex items-center gap-1 font-mono text-xs text-ink-3">
      <span className="mr-1">Less</span>
      {LEVEL_FILL.map((fill) => (
        <span
          key={fill}
          className={`${fill} rounded-[3px]`}
          style={{ width: SWATCH, height: SWATCH }}
        />
      ))}
      <span className="ml-1">More</span>
    </div>
  );
}

export function HeatmapTable({ days }: { days: Day[] }) {
  const rows = [...days].reverse().flatMap((d) =>
    d.sources.map((s, i) => ({
      ...s,
      date: d.date,
      level: d.level,
      firstOfDay: i === 0,
    })),
  );
  return (
    <details className="mt-6 text-sm">
      <summary className="cursor-pointer text-ink-2 hover:text-ink">
        Show as a table
      </summary>
      {rows.length === 0 ? (
        <p className="mt-3 text-ink-2">No activity in the last 365 days.</p>
      ) : (
        <div className="mt-3 max-h-96 overflow-auto">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-card text-xs text-ink-3">
              <tr className="border-b border-line">
                <th className="py-2 pr-4 font-normal">Date</th>
                <th className="py-2 pr-4 font-normal">Level</th>
                <th className="py-2 pr-4 font-normal">Source</th>
                <th className="py-2 pr-4 text-right font-normal">Prompts</th>
                <th className="py-2 pr-4 text-right font-normal">Sessions</th>
                <th className="py-2 pr-4 text-right font-normal">Active min</th>
                <th className="py-2 text-right font-normal">Tool calls</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r) => (
                <tr
                  key={`${r.date}-${r.kind}`}
                  className="h-9 border-b border-line last:border-0"
                >
                  <td className="pr-4 text-ink-2">
                    {r.firstOfDay ? r.date : ""}
                  </td>
                  <td className="pr-4">{r.firstOfDay ? r.level : ""}</td>
                  <td className="pr-4 font-mono text-xs">
                    {sourceTag(r.kind)}
                  </td>
                  <td className="pr-4 text-right">{r.prompts}</td>
                  <td className="pr-4 text-right">{r.sessions}</td>
                  <td className="pr-4 text-right">{r.activeMinutes}</td>
                  <td className="text-right">{r.toolCalls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
