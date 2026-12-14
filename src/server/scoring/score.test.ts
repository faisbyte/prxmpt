import { describe, expect, test } from "vitest";

import {
  dailyPoints,
  dailyScore,
  emptySignals,
  levelCutoffs,
  levelFor,
} from "./score";

describe("dailyPoints", () => {
  test("weights each signal", () => {
    const points = dailyPoints({
      prompts_substantive: 10, // 10
      prompts_short: 8, // 2
      agent_sessions: 2, // 6
      agent_active_min: 30, // 6
      tool_calls: 100, // 2
    });
    expect(points).toBeCloseTo(26);
  });

  test("caps active minutes at 480 and tool calls at 500", () => {
    const points = dailyPoints({
      ...emptySignals(),
      agent_active_min: 1000,
      tool_calls: 5000,
    });
    expect(points).toBeCloseTo(480 * 0.2 + 500 * 0.02);
  });

  test("a day of 20 short 'hi' prompts scores below one real agent session", () => {
    const spam = dailyPoints({ ...emptySignals(), prompts_short: 20 });
    const session = dailyPoints({
      ...emptySignals(),
      prompts_substantive: 3,
      agent_sessions: 1,
      agent_active_min: 25,
      tool_calls: 40,
    });
    expect(spam).toBeLessThan(session);
  });
});

describe("dailyScore", () => {
  test("is log2(1 + points)", () => {
    expect(dailyScore(0)).toBe(0);
    expect(dailyScore(7)).toBeCloseTo(3);
  });
});

describe("levels", () => {
  test("days under 3 points are level 0 whatever the cutoffs", () => {
    expect(levelFor(2.9, levelCutoffs([]))).toBe(0);
  });

  test("four distinct active days get levels 1 to 4", () => {
    const scores = [1, 2, 3, 4].map((p) => dailyScore(p + 3));
    const cutoffs = levelCutoffs(scores);
    expect([4, 5, 6, 7].map((p) => levelFor(p, cutoffs))).toEqual([
      1, 2, 3, 4,
    ]);
  });

  test("a single active day is level 4", () => {
    const cutoffs = levelCutoffs([dailyScore(10)]);
    expect(levelFor(10, cutoffs)).toBe(4);
  });

  test("tied days share the higher level", () => {
    const cutoffs = levelCutoffs([5, 5, 5, 5].map(dailyScore));
    expect(levelFor(5, cutoffs)).toBe(4);
  });

  test("eight days split into quartiles of two", () => {
    const points = [3, 4, 5, 6, 7, 8, 9, 10];
    const cutoffs = levelCutoffs(points.map(dailyScore));
    expect(points.map((p) => levelFor(p, cutoffs))).toEqual([
      1, 1, 2, 2, 3, 3, 4, 4,
    ]);
  });
});
