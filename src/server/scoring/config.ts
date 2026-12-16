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

// Ingest limits. Values outside these are rejected or clamped before storage.

export const COUNT_FIELDS = [...SIGNALS, "tokensIn", "tokensOut"] as const;

export type CountField = (typeof COUNT_FIELDS)[number];

/**
 * The most one source can add to one field on one day. Stored totals are
 * clamped to these; they are far above real use and only stop absurd values.
 */
export const DAILY_LIMITS: Record<CountField, number> = {
  prompts_substantive: 5_000,
  prompts_short: 5_000,
  agent_sessions: 1_000,
  agent_active_min: 1_440, // minutes in a day
  tool_calls: 50_000,
  tokensIn: 2_000_000_000,
  tokensOut: 200_000_000,
};

/** A gap longer than this between two events in a session counts as idle. */
export const IDLE_CAP_MS = 5 * 60_000;

/** How long an idle session's last event time is kept, to resume its clock. */
export const SESSION_MEMORY_DAYS = 30;

/** Events older than this, or more than INGEST_MAX_FUTURE_HOURS ahead, are rejected. */
export const INGEST_MAX_AGE_DAYS = LEVEL_WINDOW_DAYS;
export const INGEST_MAX_FUTURE_HOURS = 24;
