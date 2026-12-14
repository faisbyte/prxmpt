// SVG path data for a laid-out Track. Each kind of mark is one path, so a
// whole year is a handful of elements wherever it is drawn: the profile, the
// README badge and the share image.

import { AXIS_GAP, STREAK_MARK, type Track } from "./track";

const n = (v: number) => String(Math.round(v * 100) / 100);
const rect = (x: number, y: number, w: number, h: number) =>
  `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;

/** A clipped bar's cap: a short mark just past the end of the bar. */
const CAP = 1.5;

export type TrackPaths = {
  /** Prompts on active days, above the line. */
  you: string;
  /** Agent minutes on active days, below the line. */
  agents: string;
  /** Both sides of days under the active threshold. */
  quiet: string;
  caps: string;
  axis: string;
  current: string;
  longest: string;
};

export function trackPaths(track: Track): TrackPaths {
  const out = {
    you: [] as string[],
    agents: [] as string[],
    quiet: [] as string[],
    caps: [] as string[],
    axis: [] as string[],
    current: [] as string[],
    longest: [] as string[],
  };

  for (const row of track.rows) {
    out.axis.push(`M0 ${n(row.mid)}H${n(track.width)}`);
    const top = row.mid - AXIS_GAP;
    const bottom = row.mid + AXIS_GAP;

    for (const b of row.bars) {
      const active = b.tone === "active";
      if (b.up > 0) {
        (active ? out.you : out.quiet).push(
          rect(b.x, top - b.up, b.width, b.up),
        );
        if (b.upClipped)
          out.caps.push(rect(b.x, top - b.up - CAP * 2, b.width, CAP));
      }
      if (b.down > 0) {
        (active ? out.agents : out.quiet).push(
          rect(b.x, bottom, b.width, b.down),
        );
        if (b.downClipped)
          out.caps.push(rect(b.x, bottom + b.down + CAP, b.width, CAP));
      }
    }

    for (const s of row.streaks) {
      out[s.kind].push(rect(s.x1, row.streakY, s.x2 - s.x1, STREAK_MARK));
    }
  }

  return {
    you: out.you.join(""),
    agents: out.agents.join(""),
    quiet: out.quiet.join(""),
    caps: out.caps.join(""),
    axis: out.axis.join(""),
    current: out.current.join(""),
    longest: out.longest.join(""),
  };
}
