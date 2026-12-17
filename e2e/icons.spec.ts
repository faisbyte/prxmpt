import { expect, test } from "@playwright/test";

// The favicon is the header's mark: a slice of the year, you on the left and
// agents on the right, on a black tile so it reads in light and dark tab bars.

test("every page links an SVG icon, a .ico and an Apple touch icon", async ({
  page,
}) => {
  await page.goto("/");
  const head = page.locator("head");
  await expect(
    head.locator('link[rel="icon"][type="image/svg+xml"]'),
  ).toHaveCount(1);
  await expect(
    head.locator('link[rel="icon"][href^="/favicon.ico"]'),
  ).toHaveCount(1);
  await expect(
    head.locator('link[rel="apple-touch-icon"][sizes="180x180"]'),
  ).toHaveCount(1);
});

test("the SVG icon is the header's mark in the theme's colours", async ({
  request,
}) => {
  const res = await request.get("/icon.svg");
  expect(res.ok()).toBe(true);
  const svg = await res.text();
  expect(svg).toContain("#ff5a36"); // vermilion: prompts
  expect(svg).toContain("#1fa392"); // sea green: agent minutes
  expect(svg).not.toContain("<text"); // no letter, so it never depends on a font
});

test("/favicon.ico is a real icon file with 16, 32 and 48 pixel images", async ({
  request,
}) => {
  const res = await request.get("/favicon.ico");
  expect(res.ok()).toBe(true);
  const ico = await res.body();
  expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0]); // ICO header
  const count = ico.readUInt16LE(4);
  const sizes = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256);
  expect(sizes.sort((a, b) => a - b)).toEqual([16, 32, 48]);
});

test("the Apple touch icon is a 180 pixel PNG", async ({ page, request }) => {
  await page.goto("/");
  const href = await page
    .locator('link[rel="apple-touch-icon"]')
    .getAttribute("href");
  const res = await request.get(href!);
  expect(res.headers()["content-type"]).toBe("image/png");
  const png = await res.body();
  expect(png.readUInt32BE(16)).toBe(180); // IHDR width
  expect(png.readUInt32BE(20)).toBe(180); // IHDR height
});
