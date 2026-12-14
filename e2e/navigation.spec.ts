import { expect, test } from "@playwright/test";

import { signIn, uniqueHandle } from "./helpers";

test("the skip link is the first stop and jumps to the content", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
});

test("from the home page to sign-in and the privacy page", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Sign in" })
    .click();
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByRole("link", { name: "what prxmpt stores" }).click();
  await expect(
    page.getByRole("heading", { name: "What prxmpt stores" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Never stored" }),
  ).toBeVisible();
});

test("a failed sign-in explains what to do", async ({ page }) => {
  await page.goto("/signin?error=AccessDenied");
  await expect(
    page.getByRole("alert").filter({ hasText: "Try again" }),
  ).toBeVisible();
});

test("signed-in people skip the sign-in page", async ({ page }) => {
  await signIn(page, { handle: uniqueHandle("in") });
  await page.goto("/signin");
  await expect(page).toHaveURL(/\/settings$/);
});

test("the settings pages are reachable from the keyboard", async ({ page }) => {
  await signIn(page, { handle: uniqueHandle("nav") });
  await page.goto("/settings");
  const nav = page.getByRole("navigation", { name: "Settings" });
  await expect(nav.getByRole("link", { name: "Setup" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await nav.getByRole("link", { name: "Tokens" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/tokens$/);
  await expect(page.getByRole("heading", { name: "Tokens" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Tokens" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await nav.getByRole("link", { name: "Sources" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/sources$/);
  await expect(page.getByText("No data yet")).toBeVisible();
});

test("owners get a shortcut from their profile to the badge", async ({
  page,
}) => {
  const handle = uniqueHandle("own");
  await signIn(page, { handle });
  await page.goto(`/${handle}`);
  await page.getByRole("link", { name: "Add the badge to a README" }).click();
  await expect(page).toHaveURL(/\/settings#badge$/);
  await expect(
    page.getByRole("img", { name: `Badge preview for @${handle}` }),
  ).toBeVisible();
});
