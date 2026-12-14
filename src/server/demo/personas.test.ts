import { describe, expect, test } from "vitest";

import { addDays } from "~/lib/dates";
import { handleSchema } from "~/lib/profile";
import { DAILY_LIMITS } from "~/server/scoring/config";

import { DEMO_PERSONAS, demoActivity, demoProfile } from "./personas";

const today = "2026-12-14";
const persona = (handle: string) => {
  const p = DEMO_PERSONAS.find((x) => x.handle === handle);
  if (!p) throw new Error(`no persona ${handle}`);
  return p;
};
const prompts = (d: ReturnType<typeof demoActivity>[number]) =>
  d.prompts_substantive + d.prompts_short;
const median = (xs: number[]) =>
  [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe("demo personas", () => {
  test("four personas with valid handles", () => {
    expect(DEMO_PERSONAS.map((p) => p.handle)).toEqual([
      "demo-agents",
      "demo-chat",
      "demo-bursts",
      "demo-new",
    ]);
    for (const p of DEMO_PERSONAS) {
      expect(handleSchema.parse(p.handle)).toBe(p.handle);
    }
  });

  test.each(DEMO_PERSONAS)(
    "$handle is deterministic and stays inside the year",
    (p) => {
      const days = demoActivity(p, today);
      expect(demoActivity(p, today)).toEqual(days);
      const dates = days.map((d) => d.localDate);
      expect(new Set(dates).size).toBe(dates.length);
      for (const date of dates) {
        expect(date >= addDays(today, -364) && date <= today).toBe(true);
      }
    },
  );

  test.each(DEMO_PERSONAS)("$handle respects the per-day limits", (p) => {
    for (const d of demoActivity(p, today)) {
      for (const field of Object.keys(
        DAILY_LIMITS,
      ) as (keyof typeof DAILY_LIMITS)[]) {
        expect(d[field]).toBeGreaterThanOrEqual(0);
        expect(d[field]).toBeLessThanOrEqual(DAILY_LIMITS[field]);
      }
      expect(Number.isInteger(d.prompts_substantive)).toBe(true);
    }
  });

  test("the same day offset gives the same picture on any date", () => {
    const p = persona("demo-agents");
    const a = demoActivity(p, "2026-12-14");
    const b = demoActivity(p, "2027-05-02");
    expect(b.map(({ localDate: _, ...rest }) => rest)).toEqual(
      a.map(({ localDate: _, ...rest }) => rest),
    );
  });

  test("the agent-heavy user runs agents most days, often without prompting", () => {
    const days = demoActivity(persona("demo-agents"), today);
    expect(days.length).toBeGreaterThan(280);
    const agentsOnly = days.filter(
      (d) => prompts(d) === 0 && d.agent_active_min > 0,
    );
    expect(agentsOnly.length).toBeGreaterThan(25);
    expect(median(days.map((d) => d.agent_active_min))).toBeGreaterThan(90);
    const dates = new Set(days.map((d) => d.localDate));
    for (let i = 0; i < 20; i++) {
      expect(dates.has(addDays(today, -i))).toBe(true);
    }
  });

  test("the light chat user prompts a little and rarely runs agents", () => {
    const days = demoActivity(persona("demo-chat"), today);
    expect(days.length).toBeGreaterThan(80);
    expect(days.length).toBeLessThan(200);
    const minutes = days.reduce((n, d) => n + d.agent_active_min, 0);
    const total = days.reduce((n, d) => n + prompts(d), 0);
    expect(minutes).toBeLessThan(total);
    expect(days.some((d) => d.prompts_short > d.prompts_substantive)).toBe(
      true,
    );
  });

  test("the bursty user has bursts, long gaps, one huge day and a live streak", () => {
    const days = demoActivity(persona("demo-bursts"), today);
    const byDate = new Map(days.map((d) => [d.localDate, d]));
    const sizes = days.map(prompts);
    expect(Math.max(...sizes)).toBeGreaterThan(20 * median(sizes));

    let gap = 0;
    let longestGap = 0;
    for (let i = 364; i >= 0; i--) {
      gap = byDate.has(addDays(today, -i)) ? 0 : gap + 1;
      longestGap = Math.max(longestGap, gap);
    }
    expect(longestGap).toBeGreaterThan(30);

    for (let i = 0; i < 6; i++) {
      expect(byDate.has(addDays(today, -i))).toBe(true);
    }
  });

  test("the brand-new user has only yesterday and today", () => {
    const days = demoActivity(persona("demo-new"), today);
    expect(days.map((d) => d.localDate)).toEqual([addDays(today, -1), today]);
  });

  test("model tallies add up to plausible request counts", () => {
    for (const p of DEMO_PERSONAS) {
      for (const d of demoActivity(p, today)) {
        const requests = Object.values(d.models).reduce((n, r) => n + r, 0);
        expect(requests).toBeGreaterThanOrEqual(prompts(d));
      }
    }
  });
});

describe("demoProfile", () => {
  test("is a persona's year shaped like a profile, scored for real", () => {
    const profile = demoProfile("demo-agents", today);
    const raw = demoActivity(persona("demo-agents"), today);
    expect(profile.days).toHaveLength(raw.length);
    expect(profile.days.every((d) => d.level >= 0 && d.level <= 4)).toBe(true);
    expect(profile.days[0]!.sources[0]).toMatchObject({
      kind: "claude_code",
      prompts: prompts(raw[0]!),
      activeMinutes: raw[0]!.agent_active_min,
    });
    expect(profile.stats.currentStreak).toBeGreaterThanOrEqual(20);
    const requests = profile.models.map((m) => m.requests);
    expect(requests).toEqual([...requests].sort((a, b) => b - a));
  });
});
