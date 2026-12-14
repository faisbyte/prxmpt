import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { DayTable } from "./day-table";

const source = (kind: string, prompts: number, activeMinutes: number) => ({
  kind,
  label: kind,
  prompts,
  sessions: 1,
  activeMinutes,
  toolCalls: 4,
});

test("lists each source of each day, newest first", () => {
  render(
    <DayTable
      days={[
        {
          date: "2026-03-09",
          level: 0,

          sources: [source("claude_code", 1, 0)],
        },
        {
          date: "2026-03-10",
          level: 4,

          sources: [source("claude_code", 9, 40), source("codex", 2, 0)],
        },
      ]}
    />,
  );
  const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
  expect(rows.map((r) => r.textContent)).toEqual([
    "10 Mar 2026Yesclaude-code94014",
    "codex2014",
    "9 Mar 2026Noclaude-code1014",
  ]);
  expect(
    screen.getByRole("columnheader", { name: "Agent minutes" }),
  ).toBeInTheDocument();
});

test("an empty year says so", () => {
  render(<DayTable days={[]} />);
  expect(
    screen.getByText("No activity in the last 365 days."),
  ).toBeInTheDocument();
});
