import { expect, test } from "@playwright/test";

test("home page names the product and offers GitHub sign-in", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/AI Usage/);
  await expect(
    page.getByRole("button", { name: "Sign in with GitHub" }),
  ).toBeVisible();
});
