import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { ModelList } from "./model-list";

test("ranks models with bars relative to the most used", () => {
  render(
    <ModelList
      models={[
        { name: "claude-opus-5-5", requests: 1_200 },
        { name: "claude-haiku-5-5", requests: 300 },
      ]}
    />,
  );
  const items = screen.getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual([
    "claude-opus-5-51,200 requests",
    "claude-haiku-5-5300 requests",
  ]);
  const bar = (li: HTMLElement) => within(li).getByTestId("bar").style.width;
  expect(bar(items[0]!)).toBe("100%");
  expect(bar(items[1]!)).toBe("25%");
});

test("folds the tail into one line after five models", () => {
  render(
    <ModelList
      models={Array.from({ length: 8 }, (_, i) => ({
        name: `model-${i}`,
        requests: 100 - i,
      }))}
    />,
  );
  const items = screen.getAllByRole("listitem");
  expect(items).toHaveLength(6);
  expect(items[5]).toHaveTextContent("3 other models");
  expect(items[5]).toHaveTextContent("282 requests");
});

test("says when there is nothing yet", () => {
  render(<ModelList models={[]} />);
  expect(screen.getByText("No model data yet")).toBeInTheDocument();
});
