"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";

import type { IsoDate } from "~/lib/dates";
import { longDate, plural, sourceTag } from "~/lib/format";
import {
  layoutSpine,
  SPAN,
  spinePaths,
  streakDay,
  yearNotes,
  type Spine,
  type YearNote,
} from "~/lib/spine";
import {
  agentsOnly,
  describeDay,
  streakRuns,
  trackDays,
  trackSummary,
  type TrackDay,
} from "~/lib/track";

export type SourceDay = {
  kind: string;
  prompts: number;
  sessions: number;
  activeMinutes: number;
  toolCalls: number;
};
export type YearDay = { date: IsoDate; level: number; sources: SourceDay[] };

/** Lets the overview open a day in the long year. */
export type YearScrollHandle = { goTo: (index: number) => void };

/** What kind of day it was, in a few words. */
export function dayStatus(days: TrackDay[], index: number) {
  const day = days[index]!;
  const streak = streakDay(days, index);
  return {
    kind: agentsOnly(day)
      ? "Agents worked alone"
      : day.you + day.agents === 0
        ? "No activity"
        : day.active
          ? null
          : "Under the threshold",
    streak: streak && `Day ${streak.day} of ${streak.length} in a row`,
  };
}

/** A count in tabular figures, without the gap they leave around a comma. */
function Figure({ value }: { value: number }) {
  return value
    .toLocaleString("en-US")
    .split(",")
    .map((part, i) => (
      <Fragment key={i}>
        {i > 0 && <span className="normal-nums">,</span>}
        {part}
      </Fragment>
    ));
}

/** The bars of one side. `you` is the same drawing, mirrored. */
function Side({
  side,
  paths,
  height,
}: {
  side: "you" | "agents";
  paths: ReturnType<typeof spinePaths>;
  height: number;
}) {
  return (
    <svg
      viewBox={`0 0 ${SPAN} ${height}`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      className={`absolute top-0 h-full w-[calc(50%-var(--channel))] ${
        side === "you" ? "left-0 -scale-x-100" : "right-0"
      }`}
      aria-hidden
    >
      <path d={paths.quiet[side]} className="fill-quiet" />
      <path
        d={paths[side]}
        className={side === "you" ? "fill-you" : "fill-agents"}
      />
      <path d={paths.caps[side]} className="fill-ink" />
    </svg>
  );
}

function Notes({
  notes,
  spine,
  caption,
}: {
  notes: YearNote[];
  spine: Spine;
  caption?: string;
}) {
  const bar = new Map(spine.bars.map((b) => [b.index, b]));
  return (
    <ul aria-label="Notes on the year">
      {notes.map((n) => {
        const y = spine.yOf(n.index) + spine.pitch / 2;
        const reach = bar.get(n.index)?.agents ?? 0;
        return (
          <li key={n.kind}>
            <span
              aria-hidden
              className="absolute -right-[4%] h-px bg-ink"
              style={{
                top: y - 0.5,
                left: `calc(50% + var(--channel) + ${reach.toFixed(4)} * (50% - var(--channel)) + 4px)`,
              }}
            />
            <div
              className={`absolute left-[105%] w-(--notes) pr-1 ${n.kind === "today" ? "mt-1 lg:-mt-3" : "-mt-2 lg:-mt-3"}`}
              style={{ top: y }}
            >
              <p className="text-[0.8125rem] leading-[1.15] font-semibold tracking-tight text-balance lg:text-xl">
                {n.title}
              </p>
              <p
                data-testid="note-detail"
                className="mt-2 hidden text-[0.9375rem] leading-snug text-ink-2 lg:block"
              >
                {n.detail}
                {n.kind === "today" && caption && (
                  <span className="mt-2 block">{caption}.</span>
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A year down the page. The bars are still; a reading line sticks to the
 * viewport while they scroll past, and the figures beside it show the day it
 * is on. Scrolling is native. The line itself is the slider: arrow keys move
 * it by scrolling the page.
 */
export function YearScroll({
  today,
  days,
  label,
  skipTo,
  caption,
  children,
  ref,
}: {
  ref?: React.Ref<YearScrollHandle>;
  today: IsoDate;
  days: YearDay[];
  label: string;
  /** The id of whatever follows the year. */
  skipTo: string;
  caption?: string;
  /** Shown in the figures' column beside the newest days. */
  children?: React.ReactNode;
}) {
  const year = useMemo(() => trackDays(days, today), [days, today]);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const spine = useMemo(() => layoutSpine(year), [year]);
  const paths = useMemo(() => spinePaths(spine), [spine]);
  const notes = useMemo(() => yearNotes(year, spine), [year, spine]);
  const summary = useMemo(() => {
    const { current, longest } = streakRuns(year);
    return trackSummary(year, {
      currentStreak: current?.length ?? 0,
      longestStreak: Math.max(current?.length ?? 0, longest?.length ?? 0),
    }).text;
  }, [year]);
  /** The widest figure of the year decides the type size, so it never jumps. */
  const digits = useMemo(
    () =>
      Math.max(
        3,
        ...year.map((d) => {
          const n = Math.max(d.you, d.agents);
          return String(n).length + (n > 999 ? 0.4 : 0);
        }),
      ),
    [year],
  );

  const last = year.length - 1;
  const [index, setIndex] = useState(last);
  /** How far the line is drawn off its pin, for days the page can't reach. */
  const [nudge, setNudge] = useState(0);
  const chart = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  /** The scroll position goTo left us at; ignored until it changes. */
  const held = useRef<number | null>(null);

  /** Where the sticky line is on the chart, in pixels from today. */
  const linePosition = useCallback(() => {
    if (!chart.current || !line.current) return 0;
    return (
      line.current.getBoundingClientRect().top -
      chart.current.getBoundingClientRect().top
    );
  }, []);

  useEffect(() => {
    let frame = 0;
    let waiting = false;
    const read = () => {
      waiting = false;
      if (held.current !== null) {
        if (Math.abs(window.scrollY - held.current) < 1) return;
        held.current = null;
        setNudge(0);
      }
      // React skips the render when the day hasn't changed.
      setIndex(spine.indexAt(linePosition()));
    };
    const queue = () => {
      if (waiting) return;
      waiting = true;
      frame = requestAnimationFrame(read);
    };
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, [spine, linePosition]);

  /** Scrolls the page so that a day is under the line. */
  const goTo = (to: number, behavior: "instant" | "smooth" = "instant") => {
    if (!chart.current || !line.current) return;
    const next = Math.max(spine.from, Math.min(last, to));
    const y = spine.yOf(next);
    const pin = parseFloat(getComputedStyle(line.current).top) || 0;
    const top =
      window.scrollY + chart.current.getBoundingClientRect().top + y - pin;
    if (behavior === "smooth") {
      held.current = null;
      setNudge(0);
      window.scrollTo({ top, behavior });
      return;
    }
    window.scrollTo({ top, behavior });
    held.current = window.scrollY;
    const off = y - linePosition();
    setNudge(Math.abs(off) < spine.pitch / 2 ? 0 : off);
    setIndex(next);
  };

  useImperativeHandle(ref, () => ({ goTo }));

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

  const day = year[index]!;
  const status = dayStatus(year, index);
  const streak = streakDay(year, index);
  const bar = spine.bars[last - index];
  const quiet = !day.active;
  const sources = (byDate.get(day.date)?.sources ?? []).filter(
    (s) => s.sessions + s.toolCalls > 0,
  );

  // A few days don't fill the column next to the pinned figures, so whatever
  // sits beside them goes underneath instead.
  const short = spine.height < 700;

  return (
    <div
      className={`year relative lg:grid ${short ? "year-short" : ""}`}
      data-testid="year"
      style={{ "--pitch": `${spine.pitch}px` } as React.CSSProperties}
    >
      <p className="sr-only">{summary}</p>

      <div className="contents lg:block">
        {!short && children}
        {caption && (
          <p className="pb-4 text-sm text-ink-2 lg:hidden">{caption}</p>
        )}
        <div
          data-testid="day-readout"
          className="year-figures"
          style={{ "--digits": digits } as React.CSSProperties}
        >
          <div className="contents lg:flex lg:h-(--above) lg:flex-col lg:justify-end">
            <p
              data-testid="readout-date"
              className="year-date font-semibold tracking-tight whitespace-nowrap"
            >
              {longDate(day.date)}
            </p>
            <p className="year-figure year-you">
              <span
                data-testid="figure-you"
                className={quiet ? "text-ink-3" : "text-you"}
              >
                <Figure value={day.you} />
              </span>
              <span className="year-unit">
                {day.you === 1 ? "prompt" : "prompts"}
              </span>
            </p>
          </div>
          <div aria-hidden className="year-figures-rule" />
          <p className="year-figure year-agents">
            <span
              data-testid="figure-agents"
              className={quiet ? "text-ink-3" : "text-agents"}
            >
              <Figure value={day.agents} />
            </span>
            <span className="year-unit">
              {day.agents === 1 ? "agent minute" : "agent minutes"}
            </span>
          </p>
          <div className="year-status">
            {status.kind && (
              <p>
                {agentsOnly(day) ? (
                  <>
                    Agents <span className="max-lg:sr-only">worked</span> alone
                  </>
                ) : (
                  status.kind
                )}
              </p>
            )}
            {streak && (
              <p>
                Day {streak.day} of {streak.length}{" "}
                <span className="max-lg:sr-only">in a row</span>
              </p>
            )}
            {sources.map((s) => (
              <p key={s.kind} className="hidden text-ink-2 lg:block">
                {sources.length > 1 || s.kind !== "claude_code"
                  ? `${sourceTag(s.kind)}: `
                  : ""}
                {plural(s.sessions, "session")},{" "}
                {plural(s.toolCalls, "tool call")}
              </p>
            ))}
          </div>
          {!short && (
            <p className="year-skip">
              <a href={`#${skipTo}`} className="link">
                Skip <span className="max-lg:sr-only">the year</span>
              </a>
            </p>
          )}
          {caption && (
            <p className="mt-3 hidden text-sm text-ink-2 lg:block">{caption}</p>
          )}
        </div>
      </div>

      <div
        ref={chart}
        className="year-chart relative cursor-pointer"
        style={{ height: spine.height }}
        onClick={(e) => {
          const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
          const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
          goTo(spine.indexAt(y - spine.pitch / 2), calm ? "instant" : "smooth");
        }}
      >
        <Side side="you" paths={paths} height={spine.height} />
        <Side side="agents" paths={paths} height={spine.height} />

        <div aria-hidden>
          <span className="absolute inset-y-0 left-1/2 w-px bg-ink" />
          {spine.streaks.map((s) => (
            <span
              key={s.kind}
              data-streak={s.kind}
              className={`absolute left-1/2 -ml-0.5 w-[5px] ${s.kind === "current" ? "bg-ink" : "bg-streak-longest"}`}
              style={{ top: s.y, height: s.height }}
            />
          ))}
          {spine.months.map((m) => (
            <span
              key={m.y}
              data-testid="months"
              className="year-month"
              style={{ top: m.y + spine.pitch + 3 }}
            >
              {m.label}
            </span>
          ))}
        </div>

        <Notes notes={notes} spine={spine} caption={caption} />

        {/* Thin bars turn black under the line; thick ones show the line itself. */}
        {bar && !short && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0"
            style={{
              height: spine.pitch,
              transform: `translateY(${bar.y}px)`,
            }}
          >
            <span
              className="absolute left-0 h-full w-[calc(50%-var(--channel))] origin-right bg-ink"
              style={{ transform: `scaleX(${bar.you.toFixed(4)})` }}
            />
            <span
              className="absolute right-0 h-full w-[calc(50%-var(--channel))] origin-left bg-ink"
              style={{ transform: `scaleX(${bar.agents.toFixed(4)})` }}
            />
          </div>
        )}

        <div
          ref={line}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-orientation="vertical"
          aria-valuemin={spine.from}
          aria-valuemax={last}
          aria-valuenow={index}
          aria-valuetext={describeDay(day)}
          className="year-line group"
          style={{ height: spine.pitch }}
          onKeyDown={(e) => {
            const to = keys[e.key];
            if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
            e.preventDefault();
            goTo(to);
          }}
        >
          <span
            className="year-rule"
            style={nudge ? { transform: `translateY(${nudge}px)` } : undefined}
          />
        </div>
      </div>
      {short && children && <div className="year-under">{children}</div>}
    </div>
  );
}
