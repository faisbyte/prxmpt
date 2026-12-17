import { expect, test } from "@playwright/test";

import { createToken, realBatches, signIn, uniqueHandle } from "./helpers";

test("setup leads with the one-line command for this server", async ({
  page,
}) => {
  await signIn(page, { handle: uniqueHandle("cmd") });
  await page.goto("/settings");
  await expect(page.getByTestId("cli-command")).toContainText(
    "npx @prxmpt/cli --server http://localhost:3100",
  );
  await expect(page.getByTestId("setup-snippet")).toBeHidden();
});

test("the manual setup fills in a new token and this site's endpoint", async ({
  page,
}) => {
  await signIn(page, { handle: uniqueHandle("setup") });
  await page.goto("/settings");
  await page.getByText("Advanced: set it up by hand").click();

  const snippet = page.getByTestId("setup-snippet");
  await expect(snippet).toContainText(
    'export OTEL_EXPORTER_OTLP_ENDPOINT="http://localhost:3100/api/otlp"',
  );
  await expect(snippet).toContainText("Authorization=Bearer <token>");

  await page.getByLabel("Token name").fill("laptop");
  await page.getByRole("button", { name: "Create token" }).click();
  const token = await page.getByTestId("new-token").textContent();
  await expect(snippet).toContainText(`Authorization=Bearer ${token}`);

  await page.getByRole("tab", { name: "~/.claude/settings.json" }).click();
  await expect(snippet).toContainText(
    '"OTEL_EXPORTER_OTLP_PROTOCOL": "http/json"',
  );
});

test("a connected source is listed and can be deleted with its history", async ({
  page,
  request,
}) => {
  const handle = uniqueHandle("src");
  const { id } = await signIn(page, { handle });
  const token = await createToken(id);
  for (const { path, body } of await realBatches()) {
    await request.post(`/api/otlp/v1/${path}`, {
      headers: { authorization: `Bearer ${token}` },
      data: body,
    });
  }

  await page.goto("/settings/sources");
  const row = page.getByRole("listitem").filter({ hasText: "claude-code" });
  await expect(row).toContainText("Last data");
  await row.getByRole("button", { name: "Delete" }).click();
  await row
    .getByRole("button", { name: "Delete claude-code and its history" })
    .click();
  await expect(page.getByText("No data yet")).toBeVisible();

  await page.goto(`/${handle}`);
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
});

test("a private profile is hidden from visitors", async ({ page, browser }) => {
  const handle = uniqueHandle("priv");
  await signIn(page, { handle });
  await page.goto("/settings");
  await page.getByRole("checkbox", { name: "Public profile" }).uncheck();
  await expect(page.getByRole("status")).toHaveText(
    "Saved. Only you can see your profile.",
  );

  const visitor = await browser.newPage();
  expect((await visitor.goto(`/${handle}`))?.status()).toBe(404);
});

test("the badge snippet points at this user's badge", async ({ page }) => {
  const handle = uniqueHandle("bdg");
  await signIn(page, { handle });
  await page.goto("/settings");
  await expect(page.getByTestId("badge-snippet")).toContainText(
    `http://localhost:3100/badge/${handle}.svg`,
  );
});
