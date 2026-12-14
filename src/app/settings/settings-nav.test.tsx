import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { SettingsNavLinks } from "./settings-nav";

test("links every settings page and marks the current one", () => {
  render(<SettingsNavLinks pathname="/settings/tokens" />);
  const nav = screen.getByRole("navigation", { name: "Settings" });
  const links = screen.getAllByRole("link");
  expect(nav).toContainElement(links[0]!);
  expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
    ["Setup", "/settings"],
    ["Tokens", "/settings/tokens"],
    ["Sources", "/settings/sources"],
  ]);
  expect(screen.getByRole("link", { name: "Tokens" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByRole("link", { name: "Setup" })).not.toHaveAttribute(
    "aria-current",
  );
});
