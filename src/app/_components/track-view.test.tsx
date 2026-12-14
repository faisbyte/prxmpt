import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { TrackView } from "./track-view";

const today = "2026-03-10";

const source = (
  over: Partial<{
    prompts: number;
    activeMinutes: number;
    sessions: number;
    toolCalls: number;
  }> = {},
) => ({
  kind: "claude_code",
  label: "Claude Code",
  prompts: 0,
  sessions: 0,
  activeMinutes: 0,
  toolCalls: 0,
  ...over,
});

const days = [
  {
    date: "2026-03-10",
    level: 4,
    points: 40,
    sources: [
      source({ prompts: 12, activeMinutes: 48, sessions: 3, toolCalls: 120 }),
    ],
  },
  {
    date: "2026-03-09",
    level: 2,
    points: 9,
    sources: [source({ activeMinutes: 25, sessions: 1, toolCalls: 30 })],
  },
  {
    date: "2026-03-08",
    level: 3,
    points: 12,
    sources: [source({ prompts: 6 })],
  },
  // An earlier five-day run, longer than the current streak.
  ...["2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06"].map(
    (date) => ({
      date,
      level: 3,
      points: 12,
      sources: [source({ prompts: 6 })],
    }),
  ),
];

function setup(d = days) {
  const user = userEvent.setup();
  render(<TrackView today={today} days={d} label="Ada's activity" />);
  return {
    user,
    slider: screen.getByRole("slider", { name: "Ada's activity" }),
  };
}

const readout = () => screen.getByTestId("day-readout");

describe("TrackView", () => {
  test("starts on today", () => {
    const { slider } = setup();
    expect(slider).toHaveAttribute("aria-valuenow", "364");
    expect(slider).toHaveAttribute(
      "aria-valuetext",
      "Tue, 10 Mar 2026: 12 prompts, 48 agent minutes",
    );
    expect(readout()).toHaveTextContent("Tue, 10 Mar 2026");
  });

  test("arrow keys move one day and the readout follows", async () => {
    const { user, slider } = setup();
    slider.focus();
    await user.keyboard("{ArrowLeft}");
    expect(slider).toHaveAttribute("aria-valuenow", "363");
    expect(readout()).toHaveTextContent("Mon, 9 Mar 2026");
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(slider).toHaveAttribute("aria-valuenow", "364");
  });

  test("Home, End and Page keys jump", async () => {
    const { user, slider } = setup();
    slider.focus();
    await user.keyboard("{Home}");
    expect(slider).toHaveAttribute("aria-valuenow", "0");
    // PageUp moves forward a week, as on any slider.
    await user.keyboard("{PageUp}");
    expect(slider).toHaveAttribute("aria-valuenow", "7");
    await user.keyboard("{End}{PageDown}");
    expect(slider).toHaveAttribute("aria-valuenow", "357");
  });

  test("the playhead moves with the selection", async () => {
    const { user, slider } = setup();
    const heads = () =>
      [...document.querySelectorAll("[data-playhead]")].map((el) =>
        el.getAttribute("data-index"),
      );
    expect(heads()).toContain("364");
    slider.focus();
    await user.keyboard("{ArrowLeft}");
    expect(heads()).toContain("363");
    expect(heads()).not.toContain("364");
  });

  test("the readout breaks a day down by source", () => {
    setup();
    const r = within(readout());
    expect(r.getByText("claude-code")).toBeInTheDocument();
    expect(readout()).toHaveTextContent("12 prompts");
    expect(readout()).toHaveTextContent("48 agent minutes");
    expect(readout()).toHaveTextContent("3 sessions");
    expect(readout()).toHaveTextContent("120 tool calls");
  });

  test("a day agents worked alone says so", async () => {
    const { user, slider } = setup();
    slider.focus();
    await user.keyboard("{ArrowLeft}");
    expect(readout()).toHaveTextContent("Agents worked without a prompt");
  });

  test("the legend names both sides and the streaks", () => {
    setup();
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(legend).toHaveTextContent("You, prompts");
    expect(legend).toHaveTextContent("Agents, active minutes");
    expect(legend).toHaveTextContent("Current streak, 3 days");
    expect(legend).toHaveTextContent("Longest this year, 5 days");
  });

  test("screen readers get a summary of the year", () => {
    setup();
    expect(
      screen.getByText(/^8 active days in the last 365\./),
    ).toBeInTheDocument();
  });

  test("an empty year says so", () => {
    setup([]);
    expect(readout()).toHaveTextContent("No activity");
    expect(
      screen.getByText("No activity in the last 365 days."),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Legend" })).not.toHaveTextContent(
      "streak",
    );
  });
});
