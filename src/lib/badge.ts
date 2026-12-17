import { plural } from "./format";
import { overviewMarks } from "./spine";
import { THEMES } from "./themes";
import { binDays, streakRuns, type Run, type TrackDay } from "./track";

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
 * weeks so that bars stay a few pixels wide when GitHub scales the image down. Self-contained, with no
 * scripts, fonts or stylesheet: GitHub renders it on its own, as an image.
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
    `.cap,.cur,.ph{fill:${t.ink}}`,
    `.lng{fill:${t.longest}}`,
    `.ax{stroke:${t.ink};stroke-width:1;fill:none}`,
  ].join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escape(title)}">`,
    `<title>${escape(title)}</title>`,
    `<style>${style}</style>`,
    `<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" fill="${t.page}" stroke="${t.border}"/>`,
    `<text x="${PAD}" y="27" font-size="15" font-weight="700" fill="${t.ink}">@${escape(handle)}</text>`,
    `<text x="${WIDTH - PAD}" y="27" font-size="15" font-weight="700" text-anchor="end" fill="${t.ink}">${escape(streak)}</text>`,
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
    `<text x="${PAD + 12}" y="125" font-size="11" fill="${t.ink3}">You</text>`,
    `<rect class="a" x="${PAD + 46}" y="117" width="8" height="8"/>`,
    `<text x="${PAD + 58}" y="125" font-size="11" fill="${t.ink3}">Agents</text>`,
    `<text x="${WIDTH - PAD}" y="125" font-size="11" text-anchor="end" fill="${t.ink3}">${escape(`${plural(activeDays, "active day")}, self-reported on ${site}`)}</text>`,
    `</svg>`,
  ].join("");
}
