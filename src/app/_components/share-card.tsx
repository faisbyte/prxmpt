import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { plural } from "~/lib/format";
import { layoutTrack, type TrackDay } from "~/lib/track";
import { trackPaths } from "~/lib/track-svg";

// The share image (Open Graph, 1200×630). Rendered by next/og, which takes
// inline styles only and needs display:flex on any element with children.
// Colours are the light theme's tokens, fixed like the badge's.

export const SHARE_SIZE = { width: 1200, height: 630 };

const font = (file: string) =>
  readFile(join(process.cwd(), "assets/fonts", file));

/** Archivo, as static instances: the image renderer can't use variable fonts. */
export async function shareFonts() {
  const [regular, wide] = await Promise.all([
    font("Archivo-Regular.ttf"),
    font("ArchivoSemiExpanded-SemiBold.ttf"),
  ]);
  return [
    { name: "Archivo", data: regular, weight: 400 as const },
    { name: "Archivo Wide", data: wide, weight: 600 as const },
  ];
}

const WIDE = { fontFamily: "Archivo Wide", fontWeight: 600 } as const;

const C = {
  page: "#eef0f3",
  card: "#ffffff",
  ink: "#16181d",
  ink2: "#474c56",
  ink3: "#5f6571",
  line: "#d5d9df",
  you: "#3155d6",
  agents: "#b26a00",
  quiet: "#b9bec6",
  longest: "#9aa0a9",
};

const TRACK_WIDTH = 1008;
const ROW_HEIGHT = 220;
const HEAD = 10;

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div
        style={{ width: 14, height: 14, borderRadius: 3, background: color }}
      />
      <div style={{ display: "flex", color: C.ink2 }}>{label}</div>
    </div>
  );
}

export function ShareCard({
  title,
  subtitle,
  days,
  streak,
  activeDays,
  agentsOnly,
}: {
  title: string;
  subtitle: string;
  days: TrackDay[];
  streak: number;
  activeDays: number;
  agentsOnly: number;
}) {
  const track = layoutTrack(days, {
    width: TRACK_WIDTH,
    rowHeight: ROW_HEIGHT,
    rows: 1,
  });
  const p = trackPaths(track);
  const row = track.rows[0]!;
  const head = track.locate(days.length - 1).x;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: C.page,
        padding: 48,
        fontSize: 24,
        fontFamily: "Archivo",
        color: C.ink,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <svg width="28" height="28" viewBox="0 0 20 20">
            <path
              d="M3 4h2v5H3zM7 1h2v8H7zM11 5h2v4h-2zM15 3h2v6h-2z"
              fill={C.you}
            />
            <path
              d="M3 11h2v3H3zM7 11h2v6H7zM11 11h2v8h-2zM15 11h2v2h-2z"
              fill={C.agents}
            />
          </svg>
          <div style={{ display: "flex", fontSize: 28, ...WIDE }}>prxmpt</div>
        </div>
        <div style={{ display: "flex", color: C.ink3 }}>Self-reported</div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          marginTop: 28,
          padding: "32px 48px",
          background: C.card,
          borderRadius: 20,
          border: `1px solid ${C.line}`,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", fontSize: 44, ...WIDE }}>
              {title}
            </div>
            <div style={{ display: "flex", color: C.ink2 }}>{subtitle}</div>
          </div>
          {streak > 0 ? (
            <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
              <div style={{ display: "flex", fontSize: 72, ...WIDE }}>
                {streak.toLocaleString("en-US")}
              </div>
              <div style={{ display: "flex", color: C.ink2 }}>day streak</div>
            </div>
          ) : (
            <div style={{ display: "flex", color: C.ink2 }}>
              No current streak
            </div>
          )}
        </div>

        <div style={{ display: "flex", marginTop: 28 }}>
          <svg
            width={TRACK_WIDTH}
            height={ROW_HEIGHT + HEAD}
            viewBox={`0 ${-HEAD} ${TRACK_WIDTH} ${ROW_HEIGHT + HEAD}`}
          >
            <path d={p.axis} stroke={C.line} strokeWidth="1" fill="none" />
            <path d={p.quiet} fill={C.quiet} />
            <path d={p.you} fill={C.you} />
            <path d={p.agents} fill={C.agents} />
            <path d={p.caps} fill={C.ink} />
            <path d={p.longest} fill={C.longest} />
            <path d={p.current} fill={C.ink} />
            <path d={`M${head - 5} ${-HEAD}h10l-5 6z`} fill={C.ink} />
            <path
              d={`M${head} ${-HEAD + 5}V${row.bottom}`}
              stroke={C.ink}
              strokeWidth="1.5"
            />
          </svg>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: "auto",
            fontSize: 22,
          }}
        >
          <div style={{ display: "flex", gap: 28 }}>
            <Swatch color={C.you} label="You, prompts" />
            <Swatch color={C.agents} label="Agents, active minutes" />
          </div>
          <div style={{ display: "flex", gap: 28, color: C.ink2 }}>
            <div style={{ display: "flex" }}>
              {plural(activeDays, "active day")}
            </div>
            <div style={{ display: "flex" }}>
              {plural(agentsOnly, "day")} agents alone
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
