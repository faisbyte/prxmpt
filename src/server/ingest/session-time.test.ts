import { describe, expect, test } from "vitest";

import type { ActivityEvent } from "./parse";
import { addSessionTime } from "./session-time";

const at = (time: string) => new Date(`2026-03-10T${time}Z`);
const event = (time: string, session: string | undefined = "s1") =>
  ({
    key: `${session}-${time}`,
    source: "codex",
    at: at(time),
    counts: { tool_calls: 1 },
    session,
  }) satisfies ActivityEvent;

const counts = (events: ActivityEvent[]) => events.map((e) => e.counts);

describe("addSessionTime", () => {
  test("a new session counts once, then gaps between its events are active time", () => {
    const { events, last } = addSessionTime(
      [event("09:00:00"), event("09:02:00"), event("09:02:30")],
      new Map(),
    );
    expect(counts(events)).toEqual([
      { tool_calls: 1, agent_sessions: 1 },
      { tool_calls: 1, agent_active_min: 2 },
      { tool_calls: 1, agent_active_min: 0.5 },
    ]);
    expect(last).toEqual(new Map([["s1", at("09:02:30")]]));
  });

  test("a known session carries on from its last event, without a new session", () => {
    const { events } = addSessionTime(
      [event("09:03:00")],
      new Map([["s1", at("09:02:00")]]),
    );
    expect(counts(events)).toEqual([{ tool_calls: 1, agent_active_min: 1 }]);
  });

  test("a gap over 5 minutes counts as 5", () => {
    const { events } = addSessionTime(
      [event("12:00:00")],
      new Map([["s1", at("09:00:00")]]),
    );
    expect(counts(events)).toEqual([{ tool_calls: 1, agent_active_min: 5 }]);
  });

  test("events out of order in a batch are put in order first", () => {
    const { events } = addSessionTime(
      [event("09:04:00"), event("09:00:00")],
      new Map(),
    );
    expect(events.map((e) => [e.at, e.counts])).toEqual([
      [at("09:00:00"), { tool_calls: 1, agent_sessions: 1 }],
      [at("09:04:00"), { tool_calls: 1, agent_active_min: 4 }],
    ]);
  });

  test("a late event adds no time and doesn't move the session back", () => {
    const { events, last } = addSessionTime(
      [event("08:00:00")],
      new Map([["s1", at("09:00:00")]]),
    );
    expect(counts(events)).toEqual([{ tool_calls: 1 }]);
    expect(last).toEqual(new Map([["s1", at("09:00:00")]]));
  });

  test("sessions are timed apart, and events without one are left alone", () => {
    const plain = { ...event("09:01:00"), session: undefined };
    const { events, last } = addSessionTime(
      [event("09:00:00"), event("09:01:00", "s2"), plain],
      new Map(),
    );
    expect(counts(events)).toEqual([
      { tool_calls: 1, agent_sessions: 1 },
      { tool_calls: 1, agent_sessions: 1 },
      { tool_calls: 1 },
    ]);
    expect([...last.keys()]).toEqual(["s1", "s2"]);
  });
});
