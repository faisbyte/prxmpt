// Every scoring knob lives here.

export const SIGNALS = [
  "prompts_substantive",
  "prompts_short",
  "agent_sessions",
  "agent_active_min",
  "tool_calls",
] as const;

export type Signal = (typeof SIGNALS)[number];

export const WEIGHTS: Record<Signal, number> = {
  prompts_substantive: 1.0,
  prompts_short: 0.25,
  agent_sessions: 3.0,
  agent_active_min: 0.2,
  tool_calls: 0.02,
};

/** Per-day caps, applied after summing every source for that day. */
export const CAPS: Partial<Record<Signal, number>> = {
  agent_active_min: 480,
  tool_calls: 500,
};

/** Prompts at least this long (in characters) count as substantive. */
export const SUBSTANTIVE_PROMPT_MIN_LENGTH = 40;

/** A day with fewer points than this is level 0 (inactive). */
export const ACTIVE_POINTS_THRESHOLD = 3;

/** Levels 1–4 are quartiles of the user's active-day scores over this window. */
export const LEVEL_WINDOW_DAYS = 365;
