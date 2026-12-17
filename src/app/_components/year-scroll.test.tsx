import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { addDays } from "~/lib/dates";

import { YearScroll } from "./year-scroll";

const today = "2026-03-10";
const day = (ago: number, prompts: number, activeMinutes: number) => ({
  date: addDays(today, -ago),
  level: 3,
  sources: [
    { kind: "claude_code", prompts, activeMinutes, sessions: 2, toolCalls: 30 },
  ],
});
const days = [
  day(0, 12, 48),
  day(1, 0, 25),
  day(2, 6, 0),
  ...Array.from({ length: 300 }, (_, i) => day(i + 50, 5, 60)),
];

// jsdom has no layout: the chart's box moves up as the window scrolls, and the
// reading line stays pinned at PIN, as position: sticky would have it.
const CHART_TOP = 500;
const PIN = 400;
let maxScroll = 10_000;

beforeEach(() => {
  maxScroll = 10_000;
  let scroll = 0;
  Object.defineProperty(window, "scrollY", {
    configurable: true,
    get: () => scroll,
  });
  vi.spyOn(window, "scrollTo").mockImplementation(((o: ScrollToOptions) => {
    scroll = Math.max(0, Math.min(maxScroll, o.top ?? 0));
    fireEvent.scroll(window);
  }) as typeof window.scrollTo);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
    run(0);
    return 1;
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const chart = CHART_TOP - scroll;
      const top =
        this.getAttribute("role") === "slider" ? Math.max(chart, PIN) : chart;
      return { top, left: 0, width: 100, height: 7 } as DOMRect;
    },
  );
});
afterEach(() => vi.restoreAllMocks());

function setup(d = days) {
  render(
    <YearScroll today={today} days={d} label="Ada's year" skipTo="next" />,
  );
  const slider = screen.getByRole("slider", { name: "Ada's year" });
  // The stylesheet sets this in the app.
  slider.style.top = `${PIN}px`;
  return {
    user: userEvent.setup(),
    slider,
    readout: screen.getByTestId("day-readout"),
  };
}

describe("YearScroll", () => {
  test("starts on today, with its figures", () => {
    const { slider, readout } = setup();
    expect(slider).toHaveAttribute("aria-valuenow", "364");
    expect(slider).toHaveAttribute(
      "aria-valuetext",
      "Tue, 10 Mar 2026: 12 prompts, 48 agent minutes",
    );
    expect(readout).toHaveTextContent("Tue, 10 Mar 2026");
    expect(screen.getByTestId("figure-you")).toHaveTextContent("12");
    expect(screen.getByTestId("figure-agents")).toHaveTextContent("48");
    expect(readout).toHaveTextContent("Day 3 of 3 in a row");
  });

  test("scrolling moves the year under the line and the figures follow", () => {
    const { slider, readout } = setup();
    // 100px brings today to the line; each day after that is 7px.
    act(() => window.scrollTo({ top: 107 }));
    expect(slider).toHaveAttribute("aria-valuenow", "363");
    expect(screen.getByTestId("figure-you")).toHaveTextContent("0");
    expect(readout).toHaveTextContent("Agents worked alone");
    act(() => window.scrollTo({ top: 100 + 7 * 10 }));
    expect(slider).toHaveAttribute("aria-valuenow", "354");
    expect(readout).toHaveTextContent("No activity");
  });

  test("arrow keys move the day and bring the page along", async () => {
    const { user, slider, readout } = setup();
    slider.focus();
    await user.keyboard("{ArrowDown}{ArrowLeft}");
    expect(slider).toHaveAttribute("aria-valuenow", "362");
    expect(window.scrollY).toBe(114);
    expect(readout).toHaveTextContent("Sun, 8 Mar 2026");
    await user.keyboard("{ArrowUp}");
    expect(slider).toHaveAttribute("aria-valuenow", "363");
    await user.keyboard("{PageDown}");
    expect(slider).toHaveAttribute("aria-valuenow", "356");
    await user.keyboard("{End}");
    expect(slider).toHaveAttribute("aria-valuenow", "364");
    await user.keyboard("{Home}");
    expect(slider).toHaveAttribute("aria-valuenow", "15");
  });

  test("keys reach days the page is too short to scroll to", async () => {
    const { user, slider } = setup();
    maxScroll = 110;
    slider.focus();
    await user.keyboard("{PageDown}");
    expect(slider).toHaveAttribute("aria-valuenow", "357");
    await user.keyboard("{PageDown}");
    expect(slider).toHaveAttribute("aria-valuenow", "350");
  });

  test("offers a way past the year and a summary for screen readers", () => {
    setup();
    expect(
      screen.getByRole("link", { name: /skip the year/i }),
    ).toHaveAttribute("href", "#next");
    expect(
      screen.getByText(/^303 active days in the last 365\./),
    ).toBeInTheDocument();
  });

  test("an empty year is a line with nothing on it", () => {
    const { slider, readout } = setup([]);
    expect(slider).toHaveAttribute("aria-valuenow", "364");
    expect(readout).toHaveTextContent("No activity");
  });
});
