import { expect, test } from "@playwright/test";

import { signIn, uniqueHandle } from "./helpers";

test("create a token, see it once, then revoke it", async ({ page }) => {
  await signIn(page, { handle: uniqueHandle("tok") });
  await page.goto("/settings/tokens");

  await page.getByLabel("Token name").fill("work laptop");
  await page.getByRole("button", { name: "Create token" }).click();

  const shown = page.getByTestId("new-token");
  await expect(shown).toHaveText(/^prxmpt_/);
  const row = page.getByRole("row", { name: /work laptop/ });
  await expect(row.getByText("Never used")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("new-token")).toHaveCount(0);

  await row.getByRole("button", { name: "Revoke" }).click();
  await expect(row.getByText("Revoked")).toBeVisible();
  await expect(row.getByRole("button", { name: "Revoke" })).toHaveCount(0);
});
