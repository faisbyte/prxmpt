import { expect, test } from "@playwright/test";

import { createToken, realBatches, signIn, uniqueHandle } from "./helpers";

test("connect Claude Code, then see today's activity on the public profile", async ({
  page,
  request,
  browser,
}) => {
  const handle = uniqueHandle("ada");
  const { id } = await signIn(page, { handle, name: "Ada Lovelace" });
  const token = await createToken(id);
  for (const { path, body } of await realBatches()) {
    await request.post(`/api/otlp/v1/${path}`, {
      headers: { authorization: `Bearer ${token}` },
      data: body,
    });
  }
  // The batches are stamped one minute ago; the user's time zone is UTC.
  const today = new Date(Date.now() - 60_000).toISOString().slice(0, 10);

  // A signed-out visitor sees the same public page.
  const visitor = await browser.newPage();
  await visitor.goto(`/${handle}`);

  await expect(
    visitor.getByRole("heading", { name: "Ada Lovelace" }),
  ).toBeVisible();
  await expect(visitor.getByText(/self-reported/i).first()).toBeVisible();
  await expect(visitor.getByTestId("current-streak")).toHaveText("1 day");

  const cell = visitor.locator(`[data-date="${today}"]`);
  await expect(cell).toHaveAttribute("data-level", "4");
  await cell.hover();
  const tooltip = visitor.getByRole("tooltip");
  await expect(tooltip).toContainText("claude-code");
  await expect(tooltip).toContainText("1 prompt");
  await expect(tooltip).toContainText("1 tool call");

  await visitor.getByText("Show as a table").click();
  await expect(
    visitor.getByRole("table").getByText("claude-code"),
  ).toBeVisible();
});

test("keyboard focus on the heatmap shows the same details as hover", async ({
  page,
}) => {
  const handle = uniqueHandle("kb");
  await signIn(page, { handle });
  await page.goto(`/${handle}`);
  await page.getByRole("grid").focus();
  await expect(page.getByRole("tooltip")).toContainText("No activity");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tooltip")).toBeVisible();
});

test("an unknown handle is a 404", async ({ page }) => {
  const res = await page.goto("/no-such-person-here");
  expect(res?.status()).toBe(404);
});
