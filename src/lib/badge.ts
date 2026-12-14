import type { IsoDate } from "./dates";
import { buildWeeks } from "./heatmap";

// Colours are fixed here rather than read from CSS: the SVG is served on its
// own and rendered by GitHub as an image. Both ramps pass the dataviz
// validator's ordinal checks against their background.
const THEMES = {
  light: {
    background: "#ffffff",
    border: "#e3e3e3",
    text: "#171717",
    muted: "#6b6b6b",
    levels: ["#ebedeb", "#8fc26a", "#5f9e42", "#3a7526", "#1d4a13"],
  },
  dark: {
    background: "#0d1117",
    border: "#30363d",
    text: "#e6edf3",
    muted: "#8b949e",
    levels: ["#161b22", "#2b6120", "#3f8a2c", "#62b245", "#9ad86f"],
  },
} as const;

export type BadgeTheme = keyof typeof THEMES;

const PAD = 16;
const CELL = 8;
const STEP = 10;
const GRID_TOP = 40;
const WIDTH = PAD * 2 + 53 * STEP - (STEP - CELL);
const HEIGHT = 144;
const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "#39" }[c]};`,
  );

const plural = (n: number, one: string) =>
  `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

export function renderBadge({
  handle,
  today,
  levels,
  currentStreak,
  activeDays,
  site,
  theme = "light",
}: {
  handle: string;
  today: IsoDate;
  levels: Map<IsoDate, number>;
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
  const summary = `${streak} · ${plural(activeDays, "active day")}`;
  const title = `@${handle}: ${streak.replace("No current streak", "no current streak")}, ${plural(activeDays, "active day")} in the last year (self-reported)`;

  const cells = buildWeeks(today).flatMap((week, column) =>
    week.flatMap((date, row) =>
      date
        ? [
            `<rect class="d${levels.get(date) ?? 0}" x="${PAD + column * STEP}" y="${GRID_TOP + row * STEP}" width="${CELL}" height="${CELL}" rx="2"/>`,
          ]
        : [],
    ),
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escape(title)}">`,
    `<title>${escape(title)}</title>`,
    `<style>text{font-family:${FONT}}${t.levels.map((c, i) => `.d${i}{fill:${c}}`).join("")}</style>`,
    `<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" rx="10" fill="${t.background}" stroke="${t.border}"/>`,
    `<text x="${PAD}" y="28" font-size="13" font-weight="600" fill="${t.text}">@${escape(handle)}</text>`,
    `<text x="${WIDTH - PAD}" y="28" font-size="11" text-anchor="end" fill="${t.muted}">${escape(summary)}</text>`,
    ...cells,
    `<text x="${PAD}" y="128" font-size="10" fill="${t.muted}">Self-reported AI activity</text>`,
    `<text x="${WIDTH - PAD}" y="128" font-size="10" text-anchor="end" fill="${t.muted}">${escape(site)}</text>`,
    `</svg>`,
  ].join("");
}
