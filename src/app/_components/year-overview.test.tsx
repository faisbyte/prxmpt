import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { addDays } from "~/lib/dates";

import { YearOverview } from "./year-overview";

const today = "2026-03-10";
const day = (ago: number, prompts: number, activeMinutes: number) => ({
  date: addDays(today, -ago),
  level: 3,
  sources: [
    { kind: "codex", prompts, activeMinutes, sessions: 2, toolCalls: 30 },
  ],
});
const days = [day(0, 12, 48), day(1, 0, 25), day(2, 6, 0)];

function setup(d = days) {
  const onOpen = vi.fn();
  render(
    <YearOverview today={today} days={d} label="Ada's year" onOpen={onOpen} />,
  );
  return {
    onOpen,
    user: userEvent.setup(),
    slider: screen.getByRole("slider", { name: "Ada's year" }),
    readout: screen.getByTestId("overview-readout"),
  };
}

describe("YearOverview", () => {
  test("starts on today and names the source", () => {
    const { slider, readout } = setup();
    expect(slider).toHaveAttribute("aria-valuenow", "364");
    expect(readout).toHaveTextContent("Tue, 10 Mar 2026");
    expect(readout).toHaveTextContent("12 prompts");
    expect(readout).toHaveTextContent("48 agent minutes");
    expect(readout).toHaveTextContent("codex");
  });

  test("keys move the day and the readout follows", async () => {
    const { user, slider, readout } = setup();
    slider.focus();
    await user.keyboard("{ArrowLeft}");
    expect(slider).toHaveAttribute("aria-valuenow", "363");
    expect(readout).toHaveTextContent("Agents worked alone");
    await user.keyboard("{Home}");
    expect(slider).toHaveAttribute("aria-valuenow", "0");
    expect(readout).toHaveTextContent("No activity");
    await user.keyboard("{PageUp}");
    expect(slider).toHaveAttribute("aria-valuenow", "7");
    await user.keyboard("{End}");
    expect(slider).toHaveAttribute("aria-valuenow", "364");
  });

  test("the pointer scrubs along the year", () => {
    const { slider } = setup();
    vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({
      left: 100,
      width: 730,
    } as DOMRect);
    fireEvent.pointerMove(slider, { clientX: 101, pointerType: "mouse" });
    expect(slider).toHaveAttribute("aria-valuenow", "0");
    fireEvent.pointerMove(slider, { clientX: 465, pointerType: "mouse" });
    expect(slider).toHaveAttribute("aria-valuenow", "182");
  });

  test("opens the chosen day in the long year", async () => {
    const { user, slider, onOpen } = setup();
    slider.focus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    await user.click(screen.getByRole("button", { name: "Go to this day" }));
    expect(onOpen).toHaveBeenCalledWith(362);
  });

  test("a day before the long year begins has nothing to open", async () => {
    const { user, slider } = setup();
    slider.focus();
    await user.keyboard("{Home}");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  test("an empty year is a line with nothing to open", () => {
    const { readout } = setup([]);
    expect(readout).toHaveTextContent("No activity");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
