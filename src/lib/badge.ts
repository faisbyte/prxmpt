import { plural } from "./format";
import { overviewMarks } from "./spine";
import { binDays, streakRuns, type Run, type TrackDay } from "./track";

// Colours are fixed here rather than read from CSS: GitHub renders the SVG on
// its own, as an image, with no access to the site's stylesheet. They are the
// tokens of globals.css, and badge.test.ts fails if the two drift apart.
const THEMES = {
  light: {
    background: "#ffffff",
    border: "#dbdbdb",
    text: "#000000",
    muted: "#6b6b6b",
    you: "#e23a16",
    agents: "#007d66",
    quiet: "#c9c9c9",
    longest: "#8c8c8c",
  },
  dark: {
    background: "#0a0a0a",
    border: "#3b3b3b",
    text: "#ffffff",
    muted: "#949494",
    you: "#ff5a36",
    agents: "#1fa392",
    quiet: "#4a4a4a",
    longest: "#8c8c8c",
  },
} as const;

export type BadgeTheme = keyof typeof THEMES;

const WIDTH = 480;
const HEIGHT = 136;
const PAD = 16;
const CHART_TOP = 40;
const FONT = "system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "#39" }[c]};`,
  );

/**
 * The README badge: the year on its side, as at the top of a profile, in
 * weeks so that bars stay a few pixels wide when GitHub scales the image down. Self-contained, no scripts or fonts.
 */
export function renderBadge({
  handle,
  days,
  currentStreak,
  activeDays,
  site,
  theme = "light",
}: {
  handle: string;
  /** The year, from trackDays. */
  days: TrackDay[];
  currentStreak: number;
  activeDays: number;
  site: string;
  theme?: BadgeTheme;
}): string {
  const t = THEMES[theme];
  const streak =
    currentStreak > 0
      ? `${currentStreak.toLocaleString("en-US")}-day streak`
      : "No current streak";
  const title = `@${handle}: ${currentStreak > 0 ? streak : "no current streak"}, ${plural(activeDays, "active day")} in the last year (self-reported)`;

  // Streaks come from the days, then move onto the week each day falls in.
  // Bins are counted back from today, so the first one may be short.
  const weeks = binDays(days, 7);
  const shift = weeks.length * 7 - days.length;
  const toWeeks = (r: Run | null) =>
    r && {
      from: Math.floor((r.from + shift) / 7),
      to: Math.floor((r.to + shift) / 7),
      length: r.length,
    };
  const daily = streakRuns(days);
  const m = overviewMarks(weeks, {
    width: WIDTH - PAD * 2,
    half: 31,
    channel: 3,
    streak: 4,
    cap: 2,
    runs: { current: toWeeks(daily.current), longest: toWeeks(daily.longest) },
  });

  const style = [
    `text{font-family:${FONT}}`,
    `.y{fill:${t.you}}`,
    `.a{fill:${t.agents}}`,
    `.q{fill:${t.quiet}}`,
    `.cap,.cur,.ph{fill:${t.text}}`,
    `.lng{fill:${t.longest}}`,
    `.ax{stroke:${t.text};stroke-width:1;fill:none}`,
  ].join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escape(title)}">`,
    `<title>${escape(title)}</title>`,
    `<style>${style}</style>`,
    `<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" fill="${t.background}" stroke="${t.border}"/>`,
    `<text x="${PAD}" y="27" font-size="15" font-weight="700" fill="${t.text}">@${escape(handle)}</text>`,
    `<text x="${WIDTH - PAD}" y="27" font-size="15" font-weight="700" text-anchor="end" fill="${t.text}">${escape(streak)}</text>`,
    `<g transform="translate(${PAD} ${CHART_TOP})">`,
    `<path class="ax" d="${m.axis}"/>`,
    `<path class="q" d="${m.quiet}"/>`,
    `<path class="y" d="${m.you}"/>`,
    `<path class="a" d="${m.agents}"/>`,
    `<path class="cap" d="${m.caps}"/>`,
    `<path class="lng" d="${m.longest}"/>`,
    `<path class="cur" d="${m.current}"/>`,
    // Today: a thin line with heavy ends, the marker of the profile's chart.
    `<path class="ph" d="M${m.now - 0.5} -4h1v${m.height + 8}h-1zM${m.now - 1.5} -4h3v5h-3zM${m.now - 1.5} ${m.height - 1}h3v5h-3z"/>`,
    `</g>`,
    `<rect class="y" x="${PAD}" y="117" width="8" height="8"/>`,
    `<text x="${PAD + 12}" y="125" font-size="11" fill="${t.muted}">You</text>`,
    `<rect class="a" x="${PAD + 46}" y="117" width="8" height="8"/>`,
    `<text x="${PAD + 58}" y="125" font-size="11" fill="${t.muted}">Agents</text>`,
    `<text x="${WIDTH - PAD}" y="125" font-size="11" text-anchor="end" fill="${t.muted}">${escape(`${plural(activeDays, "active day")}, self-reported on ${site}`)}</text>`,
    `</svg>`,
  ].join("");
}
