// Demo profiles for local development and visual tests. Each persona's days
// depend only on how many days ago they are, so the picture is the same
// whenever it is seeded.

import { addDays, type IsoDate } from "~/lib/dates";
import { DAILY_LIMITS, type CountField } from "~/server/scoring/config";
import { scoreUser } from "~/server/scoring/score-user";

type Counts = Record<CountField, number> & { models: Record<string, number> };
export type DemoDay = Counts & { localDate: IsoDate };

type Rand = () => number;
type Sketch = {
  substantive: number;
  short: number;
  sessions: number;
  minutes: number;
  toolCalls: number;
  /** Share of requests per model; the shares add up to 1. */
  mix: Record<string, number>;
};

export type DemoPersona = {
  handle: string;
  name: string;
  timezone: string;
  seed: number;
  /** What happened `offset` days before today, or null for nothing. */
  day: (offset: number, rand: Rand) => Sketch | null;
};

const OPUS = "claude-opus-5-5";
const SONNET = "claude-sonnet-5-5";
const HAIKU = "claude-haiku-5-5";

/** mulberry32: small, fast and deterministic. */
function rng(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rand: Rand, lo: number, hi: number) =>
  Math.round(lo + rand() * (hi - lo));

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    // Runs agents nearly every day, and often lets them work over the weekend.
    handle: "demo-agents",
    name: "Noor Haddad",
    timezone: "Europe/Berlin",
    seed: 1,
    day(offset, rand) {
      // A few days off, but not in the last three weeks.
      if (offset >= 20 && rand() < 0.12) return null;
      const weekend = offset % 7 === 1 || offset % 7 === 2;
      const alone = rand() < (weekend ? 0.45 : 0.06);
      const season = 1 + 0.35 * Math.sin(offset / 58);
      const minutes = alone
        ? between(rand, 30, 200)
        : Math.round(between(rand, 60, 420) * season);
      return {
        substantive: alone ? 0 : Math.round(between(rand, 6, 36) * season),
        short: alone ? 0 : between(rand, 0, 12),
        sessions: alone ? between(rand, 1, 3) : between(rand, 2, 8),
        minutes,
        toolCalls: Math.round(minutes * (1.2 + rand())),
        mix: { [OPUS]: 0.62, [SONNET]: 0.23, [HAIKU]: 0.15 },
      };
    },
  },
  {
    // Asks a few quick questions a couple of times a week.
    handle: "demo-chat",
    name: "Theo Lindqvist",
    timezone: "America/New_York",
    seed: 2,
    day(_offset, rand) {
      if (rand() > 0.38) return null;
      const minutes = rand() < 0.15 ? between(rand, 2, 15) : 0;
      return {
        substantive: between(rand, 0, 6),
        short: between(rand, 1, 9),
        sessions: minutes > 0 ? 1 : 0,
        minutes,
        toolCalls: Math.round(minutes * 0.5),
        mix: { [SONNET]: 0.8, [HAIKU]: 0.2 },
      };
    },
  },
  {
    // Long quiet stretches, then weeks of very heavy use.
    handle: "demo-bursts",
    name: "Priya Raman",
    timezone: "Asia/Kolkata",
    seed: 3,
    day(offset, rand): Sketch | null {
      if (offset === 160) {
        return {
          substantive: 1_480,
          short: 140,
          sessions: 40,
          minutes: 1_380,
          toolCalls: 4_800,
          mix: { [OPUS]: 0.7, [HAIKU]: 0.3 },
        };
      }
      const bursts = [
        [0, 8],
        [60, 78],
        [150, 172],
        [250, 262],
        [330, 345],
      ];
      const inBurst = bursts.some(([a, b]) => offset >= a! && offset <= b!);
      if (!inBurst) {
        if (rand() > 0.04) return null;
        return {
          substantive: between(rand, 0, 3),
          short: between(rand, 1, 4),
          sessions: 0,
          minutes: 0,
          toolCalls: 0,
          mix: { [SONNET]: 1 },
        };
      }
      const minutes = between(rand, 90, 500);
      return {
        substantive: between(rand, 20, 70),
        short: between(rand, 0, 15),
        sessions: between(rand, 3, 10),
        minutes,
        toolCalls: minutes * 2,
        mix: { [OPUS]: 0.5, [SONNET]: 0.35, [HAIKU]: 0.15 },
      };
    },
  },
  {
    // Connected Claude Code yesterday.
    handle: "demo-new",
    name: "Sam Okafor",
    timezone: "Pacific/Auckland",
    seed: 4,
    day(offset): Sketch | null {
      if (offset === 1) {
        return {
          substantive: 5,
          short: 1,
          sessions: 1,
          minutes: 25,
          toolCalls: 40,
          mix: { [SONNET]: 1 },
        };
      }
      if (offset === 0) {
        return {
          substantive: 10,
          short: 4,
          sessions: 2,
          minutes: 70,
          toolCalls: 120,
          mix: { [SONNET]: 0.7, [HAIKU]: 0.3 },
        };
      }
      return null;
    },
  },
];

const limit = (field: CountField, n: number) =>
  Math.min(DAILY_LIMITS[field], Math.max(0, Math.round(n)));

/** A persona's daily counts for the 365 days ending `today`, oldest first. */
export function demoActivity(persona: DemoPersona, today: IsoDate): DemoDay[] {
  const days: DemoDay[] = [];
  for (let offset = 364; offset >= 0; offset--) {
    const rand = rng(persona.seed * 1_000_003 + offset);
    const s = persona.day(offset, rand);
    if (!s) continue;

    // Each prompt makes at least one request; agents make several per session.
    const requests =
      s.substantive + s.short + s.sessions * between(rand, 4, 12);
    const models = Object.fromEntries(
      Object.entries(s.mix)
        .map(([name, share]) => [name, Math.ceil(requests * share)] as const)
        .filter(([, n]) => n > 0),
    );
    days.push({
      localDate: addDays(today, -offset),
      prompts_substantive: limit("prompts_substantive", s.substantive),
      prompts_short: limit("prompts_short", s.short),
      agent_sessions: limit("agent_sessions", s.sessions),
      agent_active_min: limit("agent_active_min", s.minutes),
      tool_calls: limit("tool_calls", s.toolCalls),
      tokensIn: limit("tokensIn", requests * between(rand, 8_000, 30_000)),
      tokensOut: limit("tokensOut", requests * between(rand, 400, 1_500)),
      models,
    });
  }
  return days;
}

/**
 * A persona's year in the shape getProfile returns, scored with the real
 * scoring code, for pages that show an example without a database.
 */
export function demoProfile(handle: string, today: IsoDate) {
  const persona = DEMO_PERSONAS.find((p) => p.handle === handle);
  if (!persona) throw new Error(`Unknown demo persona: ${handle}`);
  const rows = demoActivity(persona, today);
  const { days, stats } = scoreUser(
    rows.map((r) => ({ localDate: r.localDate, signals: r })),
    today,
  );
  const scored = new Map(days.map((d) => [d.localDate, d]));
  const models = new Map<string, number>();
  for (const r of rows) {
    for (const [name, n] of Object.entries(r.models)) {
      models.set(name, (models.get(name) ?? 0) + n);
    }
  }
  return {
    user: { handle: persona.handle, name: persona.name },
    today,
    days: rows.map((r) => ({
      date: r.localDate,
      level: scored.get(r.localDate)?.level ?? 0,
      points: scored.get(r.localDate)?.points ?? 0,
      sources: [
        {
          kind: "claude_code",
          label: "Claude Code",
          prompts: r.prompts_substantive + r.prompts_short,
          sessions: r.agent_sessions,
          activeMinutes: r.agent_active_min,
          toolCalls: r.tool_calls,
        },
      ],
    })),
    stats: {
      currentStreak: stats.currentStreak,
      longestStreak: stats.longestStreak,
      activeDays365: stats.activeDays365,
    },
    models: [...models]
      .map(([name, requests]) => ({ name, requests }))
      .sort((a, b) => b.requests - a.requests),
  };
}
