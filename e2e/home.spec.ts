import { expect, test } from "@playwright/test";

import { signIn, uniqueHandle } from "./helpers";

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
  await expect(
    page.getByRole("button", { name: "Sign in with GitHub" }),
  ).toBeVisible();
});

test("home page says which tools it reads", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByText("It reads telemetry from Claude Code and Codex"),
  ).toBeVisible();
});

test("the headline reads as one sentence", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Your year in prompts and agent minutes",
    }),
  ).toBeVisible();
});

test("scrolling the home page moves through the year", async ({ page }) => {
  await page.goto("/");
  const line = page.getByRole("slider", {
    name: "Example year of activity by day",
  });
  await expect(line).toHaveAttribute("aria-valuenow", "364");
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 1200);
  await expect(line).toHaveAttribute("aria-valuenow", /^(2\d\d|1\d\d)$/);
  const day = Number(await line.getAttribute("aria-valuenow"));
  await page.mouse.wheel(0, 400);
  await expect
    .poll(async () => Number(await line.getAttribute("aria-valuenow")))
    .toBeLessThan(day);
});

test("the year can be skipped", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Skip the year" }).click();
  await expect(page).toHaveURL(/#connect$/);
  await expect(
    page.getByRole("heading", { name: "Connect with one command" }),
  ).toBeInViewport();
});

test("home page shows the one-line setup, with manual setup as an option", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("cli-command")).toContainText(
    "npx @prxmpt/cli --server http://localhost:3100",
  );
  await page.getByText("Advanced: set it up by hand").click();
  await expect(page.getByText("OTEL_EXPORTER_OTLP_ENDPOINT")).toBeVisible();
});

test("signed-in people reach their profile from the header and the main button", async ({
  page,
}) => {
  const handle = uniqueHandle("home");
  await signIn(page, { handle });

  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Settings" })).toBeVisible();
  await nav.getByRole("link", { name: "Your profile" }).click();
  await expect(page).toHaveURL(new RegExp(`/${handle}$`));
  await expect(page.getByText(`@${handle}`).first()).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "See your profile" }).click();
  await expect(page).toHaveURL(new RegExp(`/${handle}$`));
});

test("someone signed in without a handle is sent to choose one", async ({
  page,
}) => {
  await signIn(page, { handle: null });
  await page.goto("/");
  await expect(page.getByRole("link", { name: /your profile/i })).toHaveCount(
    0,
  );
  await page.getByRole("link", { name: "Choose a handle" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("signed-out people aren't shown profile links", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /your profile/i })).toHaveCount(
    0,
  );
});

test("a new, empty profile offers its owner to connect either tool", async ({
  page,
}) => {
  const handle = uniqueHandle("empty");
  await signIn(page, { handle });
  await page.goto(`/${handle}`);
  await page
    .getByRole("link", { name: "Connect Claude Code or Codex" })
    .click();
  await expect(page).toHaveURL(/\/settings$/);
});
