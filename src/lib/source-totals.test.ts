import { expect, test } from "vitest";

import { sourceTotals } from "./source-totals";

const s = (
  kind: string,
  prompts: number,
  activeMinutes = 0,
  toolCalls = 0,
) => ({
  kind,
  label: kind,
  prompts,
  sessions: 0,
  activeMinutes,
  toolCalls,
});

test("totals each source over the year, most active days first", () => {
  expect(
    sourceTotals([
      { date: "2026-03-08", sources: [s("codex", 1)] },
      {
        date: "2026-03-09",
        sources: [s("claude_code", 2, 10, 5), s("codex", 3)],
      },
      { date: "2026-03-10", sources: [s("claude_code", 4, 20, 7)] },
      { date: "2026-03-11", sources: [s("claude_code", 0, 0, 0)] },
    ]),
  ).toEqual([
    { kind: "claude_code", days: 2, prompts: 6, minutes: 30, toolCalls: 12 },
    { kind: "codex", days: 2, prompts: 4, minutes: 0, toolCalls: 0 },
  ]);
});

test("no days, no sources", () => {
  expect(sourceTotals([])).toEqual([]);
});
