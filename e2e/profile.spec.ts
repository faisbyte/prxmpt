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

  // A signed-out visitor sees the same public page.
  const visitor = await browser.newPage();
  await visitor.goto(`/${handle}`);

  await expect(
    visitor.getByRole("heading", { name: "Ada Lovelace" }),
  ).toBeVisible();
  await expect(visitor.getByText(/self-reported/i).first()).toBeVisible();
  await expect(visitor.getByTestId("current-streak")).toHaveText("1 day");

  // The playhead starts on today, and the readout breaks it down by source.
  const slider = visitor.getByRole("slider", { name: /activity by day/ });
  await expect(slider).toHaveAttribute("aria-valuenow", "364");
  const readout = visitor.getByTestId("day-readout");
  await expect(readout).toContainText("claude-code");
  await expect(readout).toContainText("1 prompt");
  await expect(readout).toContainText("1 tool call");

  await visitor.getByText("Show as a table").click();
  await expect(
    visitor.getByRole("table").getByText("claude-code"),
  ).toBeVisible();
});

test("the pointer scrubs along the track", async ({ page }) => {
  await page.goto("/demo-agents");
  const slider = page.getByRole("slider");
  const row = page.locator('[data-variant="wide"] [data-row]').first();
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + box.height / 3);
  await expect(slider).toHaveAttribute("aria-valuenow", "0");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await expect(slider).toHaveAttribute("aria-valuenow", /^18\d$/);
});

test("on a phone the track wraps into rows and still scrubs", async ({
  browser,
}) => {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  await phone.goto("/demo-bursts");
  await expect(phone.locator('[data-variant="narrow"] [data-row]')).toHaveCount(
    4,
  );
  await expect(phone.locator('[data-variant="wide"]')).toBeHidden();
  const second = phone.locator('[data-variant="narrow"] [data-row]').nth(1);
  const box = (await second.boundingBox())!;
  await phone.touchscreen.tap(box.x + 1, box.y + box.height / 3);
  await expect(phone.getByRole("slider")).toHaveAttribute(
    "aria-valuenow",
    "92",
  );
});

test("the keyboard moves the playhead and the readout follows", async ({
  page,
}) => {
  const handle = uniqueHandle("kb");
  await signIn(page, { handle });
  await page.goto(`/${handle}`);
  const slider = page.getByRole("slider");
  await slider.focus();
  await expect(page.getByTestId("day-readout")).toContainText("No activity");
  const today = await page.getByTestId("readout-date").textContent();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuenow", "363");
  await expect(page.getByTestId("readout-date")).not.toHaveText(today!);
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuenow", "0");
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", "364");
});

test("an unknown handle is a 404", async ({ page }) => {
  const res = await page.goto("/no-such-person-here");
  expect(res?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Nothing on this track" }),
  ).toBeVisible();
});
