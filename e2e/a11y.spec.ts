import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signIn, uniqueHandle } from "./helpers";

const PUBLIC = [
  "/",
  "/signin",
  "/privacy",
  "/demo-agents",
  "/demo-chat",
  "/demo-bursts",
  "/demo-new",
  "/no-such-person-here",
];
const SIGNED_IN = ["/settings", "/settings/tokens", "/settings/sources"];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    ),
  ).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const path of PUBLIC) {
      test(`${path} passes axe`, async ({ page }) => {
        await page.goto(path);
        await expectNoViolations(page);
      });
    }

    test("a profile with its table open passes axe", async ({ page }) => {
      await page.goto("/demo-agents");
      await page.getByText("Show as a table").click();
      await expectNoViolations(page);
    });

    test("onboarding passes axe", async ({ page }) => {
      await signIn(page, { handle: null });
      await page.goto("/onboarding");
      await expectNoViolations(page);
    });

    for (const path of SIGNED_IN) {
      test(`${path} passes axe`, async ({ page }) => {
        await signIn(page, { handle: uniqueHandle("a11y") });
        await page.goto(path);
        await expectNoViolations(page);
      });
    }
  });
}

test("the track does not animate when reduced motion is asked for", async ({
  browser,
}) => {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.goto("/demo-agents");
  const svg = page.locator('[data-variant="wide"] svg').first();
  expect(await svg.evaluate((el) => getComputedStyle(el).animationName)).toBe(
    "none",
  );
});
