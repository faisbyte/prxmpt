import { plural } from "./format";
import {
  binDays,
  layoutTrack,
  streakRuns,
  type Run,
  type TrackDay,
} from "./track";
import { trackPaths } from "./track-svg";

// Colours are fixed here rather than read from CSS: GitHub renders the SVG on
// its own, as an image, with no access to the site's stylesheet. The series
// steps match the site's tokens and pass the dataviz validator per theme.
const THEMES = {
  light: {
    background: "#ffffff",
    border: "#dde1e6",
    text: "#16181d",
    muted: "#5f6571",
    you: "#3155d6",
    agents: "#b26a00",
    quiet: "#b9bec6",
    axis: "#dde1e6",
    longest: "#9aa0a9",
  },
  dark: {
    background: "#181b20",
    border: "#2c3138",
    text: "#eceef2",
    muted: "#8f95a1",
    you: "#6d89f2",
    agents: "#d4841a",
    quiet: "#454b54",
    axis: "#2c3138",
    longest: "#5d636d",
  },
} as const;

export type BadgeTheme = keyof typeof THEMES;

const WIDTH = 480;
const HEIGHT = 136;
const PAD = 16;
const TRACK_TOP = 40;
const ROW_HEIGHT = 64;
const FONT = "system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "#39" }[c]};`,
  );

/**
 * The README badge: the year as a weekly Track, so bars stay a few pixels
 * wide when GitHub scales the image down. Self-contained, no scripts or fonts.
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
  const track = layoutTrack(weeks, {
    width: WIDTH - PAD * 2,
    rowHeight: ROW_HEIGHT,
    rows: 1,
    runs: { current: toWeeks(daily.current), longest: toWeeks(daily.longest) },
  });
  const p = trackPaths(track);
  const row = track.rows[0]!;
  const head = Math.round(track.locate(row.to - 1).x * 100) / 100;

  const style = [
    `text{font-family:${FONT}}`,
    `.y{fill:${t.you}}`,
    `.a{fill:${t.agents}}`,
    `.q{fill:${t.quiet}}`,
    `.cap,.cur{fill:${t.text}}`,
    `.lng{fill:${t.longest}}`,
    `.ax{stroke:${t.axis};stroke-width:1;fill:none}`,
    `.ph{fill:${t.text};stroke:${t.text}}`,
  ].join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escape(title)}">`,
    `<title>${escape(title)}</title>`,
    `<style>${style}</style>`,
    `<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" rx="12" fill="${t.background}" stroke="${t.border}"/>`,
    `<text x="${PAD}" y="28" font-size="13" font-weight="600" fill="${t.text}">@${escape(handle)}</text>`,
    `<text x="${WIDTH - PAD}" y="28" font-size="12" font-weight="600" text-anchor="end" fill="${t.text}">${escape(streak)}</text>`,
    `<g transform="translate(${PAD} ${TRACK_TOP})">`,
    `<path class="ax" d="${p.axis}"/>`,
    `<path class="q" d="${p.quiet}"/>`,
    `<path class="y" d="${p.you}"/>`,
    `<path class="a" d="${p.agents}"/>`,
    `<path class="cap" d="${p.caps}"/>`,
    `<path class="lng" d="${p.longest}"/>`,
    `<path class="cur" d="${p.current}"/>`,
    `<g class="ph"><path d="M${head - 3.5} -7h7l-3.5 4z" stroke="none"/><path d="M${head} -3V${row.bottom}" stroke-width="1"/></g>`,
    `</g>`,
    `<rect class="y" x="${PAD}" y="115" width="8" height="8" rx="2"/>`,
    `<text x="${PAD + 12}" y="122" font-size="10" fill="${t.muted}">You</text>`,
    `<rect class="a" x="${PAD + 44}" y="115" width="8" height="8" rx="2"/>`,
    `<text x="${PAD + 56}" y="122" font-size="10" fill="${t.muted}">Agents</text>`,
    `<text x="${WIDTH - PAD}" y="122" font-size="10" text-anchor="end" fill="${t.muted}">${escape(`${plural(activeDays, "active day")}, self-reported on ${site}`)}</text>`,
    `</svg>`,
  ].join("");
}
