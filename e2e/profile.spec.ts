import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { createToken, realBatches, signIn, uniqueHandle } from "./helpers";

const overview = (page: Page) =>
  page.getByRole("slider", { name: /activity by day$/ });
const longYear = (page: Page) =>
  page.getByRole("slider", { name: /year, day by day$/ });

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
  await expect(visitor.getByTestId("current-streak")).toHaveText("1");
  await expect(visitor.getByText("day in the current streak")).toBeVisible();

  // Both views of the year start on today.
  await expect(overview(visitor)).toHaveAttribute("aria-valuenow", "364");
  const readout = visitor.getByTestId("overview-readout");
  await expect(readout).toContainText("claude-code");
  await expect(readout).toContainText("1 prompt");
  await expect(longYear(visitor)).toHaveAttribute("aria-valuenow", "364");
  await expect(visitor.getByTestId("figure-you")).toHaveText("1");
  await expect(visitor.getByTestId("day-readout")).toContainText("1 tool call");

  await visitor.getByText("Show as a table").click();
  await expect(
    visitor.getByRole("table").getByText("claude-code"),
  ).toBeVisible();
});

test("the pointer scrubs along the overview", async ({ page }) => {
  await page.goto("/demo-agents");
  const slider = overview(page);
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + box.height / 3);
  await expect(slider).toHaveAttribute("aria-valuenow", "0");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await expect(slider).toHaveAttribute("aria-valuenow", /^18\d$/);
});

test("a day picked in the overview opens in the long year", async ({
  page,
}) => {
  await page.goto("/demo-agents");
  await overview(page).focus();
  for (let i = 0; i < 20; i++) await page.keyboard.press("PageDown");
  await expect(overview(page)).toHaveAttribute("aria-valuenow", "224");
  await page.getByRole("button", { name: "Go to this day" }).click();
  await expect(longYear(page)).toHaveAttribute("aria-valuenow", "224");
  await expect(longYear(page)).toBeInViewport();
});

test("a phone scrubs the overview and scrolls the year without moving sideways", async ({
  browser,
}) => {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  await phone.goto("/demo-bursts");
  const box = (await overview(phone).boundingBox())!;
  await phone.touchscreen.tap(box.x + box.width / 4, box.y + box.height / 3);
  await expect(overview(phone)).toHaveAttribute("aria-valuenow", /^9\d$/);

  // The figures stay pinned to the top while the days pass under them.
  await longYear(phone).focus();
  await phone.keyboard.press("Home");
  // The long year starts at the first active day.
  const oldest = (await longYear(phone).getAttribute("aria-valuemin"))!;
  await expect(longYear(phone)).toHaveAttribute("aria-valuenow", oldest);
  const figures = (await phone.getByTestId("day-readout").boundingBox())!;
  expect(figures.y).toBeGreaterThanOrEqual(-1);
  expect(figures.y).toBeLessThan(844 / 2);

  expect(
    await phone.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("a phone shows the bars of the overview in full colour", async ({
  browser,
}) => {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    colorScheme: "light",
  });
  await phone.goto("/demo-chat");
  const shot = (await overview(phone).screenshot()).toString("base64");
  // Columns with at least 10 pixels of the exact ink, not a faded edge of it.
  const solid = await phone.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    let columns = 0;
    for (let x = 0; x < image.width; x++) {
      let run = 0;
      for (let y = 0; y < image.height; y++) {
        const i = (y * image.width + x) * 4;
        if (data[i] === 226 && data[i + 1] === 58 && data[i + 2] === 22) run++;
      }
      if (run >= 10) columns++;
    }
    return columns;
  }, shot);
  // 120 active days, some next to each other.
  expect(solid).toBeGreaterThan(60);
});

test("the keyboard moves the day and the readout follows", async ({ page }) => {
  const handle = uniqueHandle("kb");
  await signIn(page, { handle });
  await page.goto(`/${handle}`);
  const slider = overview(page);
  const readout = page.getByTestId("overview-readout");
  await slider.focus();
  await expect(readout).toContainText("No activity");
  const today = await readout.textContent();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuenow", "363");
  await expect(readout).not.toHaveText(today!);
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuenow", "0");
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", "364");
});

test("an unknown handle is a 404", async ({ page }) => {
  const res = await page.goto("/no-such-person-here");
  expect(res?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Nothing at this address" }),
  ).toBeVisible();
});
