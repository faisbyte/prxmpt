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

test("home page shows the one-line setup, with manual setup as an option", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("cli-command")).toContainText(
    "npx prxmpt --server http://localhost:3100",
  );
  await page.getByText("Advanced: set it up by hand").click();
  await expect(page.getByText("OTEL_EXPORTER_OTLP_ENDPOINT")).toBeVisible();
});
