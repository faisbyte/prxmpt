import {
  ACTIVE_POINTS_THRESHOLD,
  CAPS,
  SIGNALS,
  WEIGHTS,
  type Signal,
} from "./config";

export type DailySignals = Record<Signal, number>;

export function emptySignals(): DailySignals {
  return {
    prompts_substantive: 0,
    prompts_short: 0,
    agent_sessions: 0,
    agent_active_min: 0,
    tool_calls: 0,
  };
}

export function dailyPoints(signals: DailySignals): number {
  let points = 0;
  for (const signal of SIGNALS) {
    const cap = CAPS[signal] ?? Infinity;
    points += WEIGHTS[signal] * Math.min(signals[signal], cap);
  }
  return points;
}

export function dailyScore(points: number): number {
  return Math.log2(1 + points);
}

/**
 * Upper score bound of levels 1, 2 and 3. null means that level is empty.
 *
 * A day's level is ceil(4 × rank / n), where rank counts the active-day scores
 * at or below it. Ties take the higher level, so a lone active day is level 4.
 */
export type LevelCutoffs = [number | null, number | null, number | null];

export function levelCutoffs(activeScores: number[]): LevelCutoffs {
  const sorted = [...activeScores].sort((a, b) => a - b);
  const n = sorted.length;
  const rank = (score: number) => sorted.filter((s) => s <= score).length;
  const cutoffFor = (level: number) => {
    const fits = sorted.filter((s) => rank(s) <= (level * n) / 4);
    return fits.length > 0 ? fits[fits.length - 1]! : null;
  };
  return [cutoffFor(1), cutoffFor(2), cutoffFor(3)];
}

export function levelFor(points: number, cutoffs: LevelCutoffs): number {
  if (points < ACTIVE_POINTS_THRESHOLD) return 0;
  const score = dailyScore(points);
  return 1 + cutoffs.filter((c) => c === null || score > c).length;
}
