// The HTTP contract between the prxmpt CLI and the server. The CLI imports
// only the types; the server validates every body with these schemas.

import { z } from "zod";

import { MODEL_NAME } from "./model-name";

import { BACKFILL_SOURCES } from "./cli-constants";

const count = z.number().int().min(0);

/**
 * One day of counts, worked out on the user's machine. Strict: a field that
 * isn't listed here, such as prompt text, makes the whole body invalid.
 */
export const backfillDaySchema = z.strictObject({
  date: z.iso.date(),
  prompts_substantive: count,
  prompts_short: count,
  agent_sessions: count,
  agent_active_min: z.number().min(0).max(1e6),
  tool_calls: count,
  tokens_in: count,
  tokens_out: count,
  models: z.record(z.string().regex(MODEL_NAME), count),
});

export const backfillBodySchema = z.strictObject({
  source: z.enum(BACKFILL_SOURCES),
  days: z
    .array(backfillDaySchema)
    .max(400)
    .refine((days) => new Set(days.map((d) => d.date)).size === days.length, {
      message: "Each date may appear once.",
    }),
});

export type BackfillDay = z.infer<typeof backfillDaySchema>;
export type BackfillBody = z.infer<typeof backfillBodySchema>;
export type BackfillResult = { stored: number; skipped: string[] };

export type StatusSource = {
  kind: string;
  label: string;
  /** When the last OTel batch arrived; null if only backfilled. */
  lastEventAt: string | null;
  today: {
    prompts: number;
    agentMinutes: number;
    sessions: number;
    toolCalls: number;
  };
};

export type StatusResponse = {
  handle: string | null;
  timezone: string;
  today: string;
  /** The name of the token making the request. */
  token: string;
  sources: StatusSource[];
};
