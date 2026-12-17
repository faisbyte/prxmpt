import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signIn } from "./helpers";

// Snapshots live in e2e/__screenshots__, one set per platform. Dates move with
// the calendar, so visual.css hides them; the demo data itself depends only on
// how many days ago each day is.

const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  mobile: { width: 390, height: 844 },
};

const shoot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(name, {
    fullPage: true,
    stylePath: "e2e/visual.css",
  });

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${device} ${colorScheme}`, () => {
      test.use({ viewport, colorScheme, timezoneId: "UTC" });
      const suffix = `${device}-${colorScheme}.png`;

      test("home", async ({ page }) => {
        await page.goto("/");
        await shoot(page, `home-${suffix}`);
      });

      test("home, signed in", async ({ page }) => {
        await signIn(page, { handle: `visual-home-${device}-${colorScheme}` });
        await page.goto("/");
        // The rest of the page is the same as signed out.
        await expect(page).toHaveScreenshot(`home-signed-in-${suffix}`, {
          stylePath: "e2e/visual.css",
        });
      });

      test("sign-in", async ({ page }) => {
        await page.goto("/signin");
        await shoot(page, `signin-${suffix}`);
      });

      test("privacy", async ({ page }) => {
        await page.goto("/privacy");
        await shoot(page, `privacy-${suffix}`);
      });

      test("device", async ({ page }) => {
        await page.goto("/device");
        await shoot(page, `device-${suffix}`);
      });

      for (const handle of [
        "demo-agents",
        "demo-chat",
        "demo-bursts",
        "demo-new",
      ]) {
        test(`profile ${handle}`, async ({ page }) => {
          await page.goto(`/${handle}`);
          await shoot(page, `profile-${handle}-${suffix}`);
        });
      }

      test("onboarding", async ({ page }) => {
        await signIn(page, { handle: null });
        await page.goto("/onboarding");
        await shoot(page, `onboarding-${suffix}`);
      });

      for (const path of ["settings", "settings/tokens", "settings/sources"]) {
        test(path, async ({ page }) => {
          await signIn(page, {
            handle: `visual-${device}-${colorScheme}-${path.split("/").length}${path.length}`,
          });
          await page.goto(`/${path}`);
          await shoot(page, `${path.replace("/", "-")}-${suffix}`);
        });
      }
    });
  }
}

test.describe("badge and share image", () => {
  for (const handle of [
    "demo-agents",
    "demo-chat",
    "demo-bursts",
    "demo-new",
  ]) {
    for (const theme of ["light", "dark"]) {
      test(`badge ${handle} ${theme}`, async ({ page }) => {
        // As GitHub shows it: an <img>, at full size and squeezed into a
        // narrow README column.
        await page.setContent(
          `<body style="margin:0;padding:16px;display:flex;gap:16px;align-items:start;background:${theme === "dark" ? "#0d1117" : "#ffffff"}">` +
            `<img src="http://localhost:3100/badge/${handle}.svg?theme=${theme}">` +
            `<img width="320" src="http://localhost:3100/badge/${handle}.svg?theme=${theme}">` +
            `</body>`,
        );
        await page.waitForFunction(() =>
          [...document.images].every((i) => i.complete && i.naturalWidth > 0),
        );
        await expect(page.locator("body")).toHaveScreenshot(
          `badge-${handle}-${theme}.png`,
        );
      });
    }
  }

  for (const [name, path] of [
    ["home", "/opengraph-image"],
    ["demo-agents", "/demo-agents/opengraph-image"],
    ["demo-chat", "/demo-chat/opengraph-image"],
  ] as const) {
    test(`share image ${name}`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveScreenshot(`og-${name}.png`);
    });
  }
});
