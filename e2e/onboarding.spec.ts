import { expect, test } from "@playwright/test";

import { signIn, uniqueHandle } from "./helpers";

test.use({ timezoneId: "Europe/Berlin" });

test("a new user picks a handle and time zone, then lands on settings", async ({
  page,
}) => {
  await signIn(page, { handle: null });
  const handle = uniqueHandle("ada");

  await page.goto("/settings");
  await expect(page).toHaveURL(/\/onboarding$/);

  await expect(page.getByLabel("Time zone")).toHaveValue("Europe/Berlin");
  await page.getByLabel("Handle").fill(handle);
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByText(`@${handle}`, { exact: true })).toBeVisible();
});

test("a taken handle shows an error and keeps the user on the form", async ({
  page,
}) => {
  const taken = uniqueHandle("taken");
  await signIn(page, { handle: taken });
  await page.context().clearCookies();
  await signIn(page, { handle: null });

  await page.goto("/onboarding");
  await page.getByLabel("Handle").fill(taken);
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByText("That handle is taken.")).toBeVisible();
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("signed-out visitors to settings are sent to sign in", async ({
  page,
}) => {
  await page.goto("/settings/tokens");
  await expect(page).toHaveURL(/\/signin$/);
  await expect(
    page.getByRole("button", { name: "Sign in with GitHub" }),
  ).toBeVisible();
});

test("onboarding only returns to the device page, never off the site", async ({
  page,
}) => {
  await signIn(page, { handle: null });
  await page.goto("/onboarding?next=//evil.example/device?code=BBBBBBBB");
  await page.getByLabel("Handle").fill(uniqueHandle("safe"));
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/localhost:3100\/settings$/);
});
