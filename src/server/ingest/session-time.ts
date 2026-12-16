// Sessions and active time for tools that don't report them (Codex). Both are
// worked out from the events themselves, the same way the CLI does it for local
// history, so live days and backfilled days mean the same thing.

import { IDLE_CAP_MS } from "~/server/scoring/config";

import type { ActivityEvent } from "./parse";

/**
 * Adds a session to the first event of each session not in `known`, and the
 * time since the session's previous event, capped, to every later one. `known`
 * maps a session to its last event so far; `last` is where each session in
 * `events` stands afterwards. Pure; events come back in time order.
 */
export function addSessionTime(
  events: ActivityEvent[],
  known: ReadonlyMap<string, Date>,
): { events: ActivityEvent[]; last: Map<string, Date> } {
  const last = new Map<string, Date>();
  const timed = [...events]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map((event) => {
      const { session, at, counts } = event;
      if (session === undefined) return event;

      const previous = last.get(session) ?? known.get(session);
      if (!previous) {
        last.set(session, at);
        return {
          ...event,
          counts: {
            ...counts,
            agent_sessions: (counts.agent_sessions ?? 0) + 1,
          },
        };
      }
      const gap = at.getTime() - previous.getTime();
      last.set(session, gap > 0 ? at : previous);
      if (gap <= 0) return event;
      return {
        ...event,
        counts: {
          ...counts,
          agent_active_min:
            (counts.agent_active_min ?? 0) +
            Math.min(gap, IDLE_CAP_MS) / 60_000,
        },
      };
    });
  return { events: timed, last };
}
