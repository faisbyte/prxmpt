import { expect, test } from "@playwright/test";

test("home page names the product and offers GitHub sign-in", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("prxmpt");
  await expect(page.getByRole("link", { name: "prxmpt" })).toBeVisible();
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
    "content",
    "prxmpt",
  );
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    "type",
    "image/svg+xml",
  );
  await expect(
    page.getByRole("button", { name: "Sign in with GitHub" }),
  ).toBeVisible();
});
