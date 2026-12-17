import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { plural } from "~/lib/format";
import { TITLE_WIDTH, titleSize } from "~/lib/share-title";
import { overviewMarks } from "~/lib/spine";
import { THEMES } from "~/lib/themes";
import type { TrackDay } from "~/lib/track";

// The share image (Open Graph, 1200×630): the first screen of a profile, in
// the light theme. Rendered by next/og, which takes inline styles only and
// needs display:flex on any element with children.

export const SHARE_SIZE = { width: 1200, height: 630 };

const font = (file: string) =>
  readFile(join(process.cwd(), "assets/fonts", file));

/** Static instances: the image renderer can't use variable fonts. */
export async function shareFonts() {
  const [regular, semibold] = await Promise.all([
    font("SchibstedGrotesk-Regular.ttf"),
    font("SchibstedGrotesk-SemiBold.ttf"),
  ]);
  const name = "Schibsted Grotesk";
  return [
    { name, data: regular, weight: 400 as const },
    { name, data: semibold, weight: 600 as const },
  ];
}

const C = THEMES.light;
const PAD = 56;
const CHART_WIDTH = SHARE_SIZE.width - PAD * 2;

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ width: 18, height: 18, background: color }} />
      <div style={{ display: "flex" }}>{label}</div>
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
  const m = overviewMarks(days, {
    width: CHART_WIDTH,
    half: 96,
    channel: 4,
    streak: 5,
    cap: 3,
  });
  const size = titleSize(title);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: C.page,
        padding: `44px ${PAD}px 40px`,
        fontSize: 24,
        fontFamily: "Schibsted Grotesk",
        color: C.ink,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <svg width="30" height="30" viewBox="0 0 20 20">
              <path
                d="M3 1h6v3H3zM0 6h9v3H0zM5 11h4v3H5zM2 16h7v3H2z"
                fill={C.you}
              />
              <path
                d="M11 1h9v3h-9zM11 6h4v3h-4zM11 11h7v3h-7zM11 16h3v3h-3z"
                fill={C.agents}
              />
            </svg>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 600 }}>
              prxmpt
            </div>
          </div>
          <div
            style={{
              display: "flex",
              maxWidth: TITLE_WIDTH,
              marginTop: 24,
              fontSize: size,
              fontWeight: 600,
              letterSpacing: -size * 0.045,
              lineHeight: 0.98,
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 18,
              fontSize: 26,
              color: C.ink2,
            }}
          >
            {subtitle}
          </div>
        </div>
        {streak > 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: streak > 99 ? 180 : 240,
                fontWeight: 600,
                letterSpacing: streak > 99 ? -10 : -14,
                lineHeight: 0.8,
                // The last digit's tracking would hang past the margin.
                marginRight: 6,
              }}
            >
              {streak.toLocaleString("en-US")}
            </div>
            <div
              style={{
                display: "flex",
                marginTop: 26,
                fontSize: 26,
                fontWeight: 600,
              }}
            >
              {`${streak === 1 ? "day" : "days"} in the current streak`}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 26, color: C.ink2 }}>
            No current streak
          </div>
        )}
      </div>

      <svg
        width={CHART_WIDTH}
        height={m.height + 16}
        viewBox={`0 -8 ${CHART_WIDTH} ${m.height + 16}`}
      >
        <path d={m.axis} stroke={C.ink} strokeWidth="1" fill="none" />
        <path d={m.quiet} fill={C.quiet} />
        <path d={m.you} fill={C.you} />
        <path d={m.agents} fill={C.agents} />
        <path d={m.caps} fill={C.ink} />
        <path d={m.longest} fill={C.longest} />
        <path d={m.current} fill={C.ink} />
        <path
          d={`M${m.now - 0.5} -8h1v${m.height + 16}h-1zM${m.now - 2} -8h4v11h-4zM${m.now - 2} ${m.height - 3}h4v11h-4z`}
          fill={C.ink}
        />
      </svg>

      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 32 }}>
          <Swatch color={C.you} label="Prompts" />
          <Swatch color={C.agents} label="Agent minutes" />
        </div>
        <div style={{ display: "flex", color: C.ink2 }}>
          {`${plural(activeDays, "active day")}, ${plural(agentsOnly, "day")} agents worked alone, self-reported`}
        </div>
      </div>
    </div>
  );
}
