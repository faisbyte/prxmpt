import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signIn, sql, uniqueHandle } from "./helpers";

async function ogImage(page: Page, path: string) {
  await page.goto(path);
  const url = await page
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  expect(url).toBeTruthy();
  return url!;
}

test("a profile has a share image of its track", async ({ page, request }) => {
  const url = await ogImage(page, "/demo-agents");
  expect(new URL(url).pathname).toMatch(/^\/demo-agents\/opengraph-image/);
  const res = await request.get(url);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  );
});

test("the home page has a share image too", async ({ page, request }) => {
  const url = await ogImage(page, "/");
  const res = await request.get(url);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
});

test("a private profile has no share image", async ({ page, request }) => {
  const handle = uniqueHandle("hid");
  const { id } = await signIn(page, { handle });
  await sql`UPDATE users SET is_public = false WHERE id = ${id}`;
  expect((await request.get(`/${handle}/opengraph-image`)).status()).toBe(404);
});
