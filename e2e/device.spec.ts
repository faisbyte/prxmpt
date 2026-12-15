import { expect, test, type APIRequestContext } from "@playwright/test";

import { signIn, uniqueHandle } from "./helpers";

async function startLogin(request: APIRequestContext, device = "studio-mac") {
  const res = await request.post("/api/cli/device/code", {
    data: { device_name: device },
  });
  expect(res.status()).toBe(200);
  return (await res.json()) as {
    device_code: string;
    user_code: string;
    verification_uri_complete: string;
  };
}

const poll = async (request: APIRequestContext, deviceCode: string) => {
  const res = await request.post("/api/cli/device/token", {
    data: { device_code: deviceCode },
  });
  return {
    status: res.status(),
    body: (await res.json()) as Record<string, string>,
  };
};

test("approving a code shows the device and hands the CLI a token", async ({
  page,
  request,
}) => {
  const handle = uniqueHandle("dev");
  await signIn(page, { handle });
  const flow = await startLogin(request, "studio-mac");

  await page.goto(flow.verification_uri_complete);
  await expect(
    page.getByRole("heading", { name: "Connect a computer" }),
  ).toBeVisible();
  await expect(page.getByTestId("user-code")).toHaveText(flow.user_code);
  await expect(page.getByText("prxmpt CLI on studio-mac")).toBeVisible();
  await expect(page.getByText(`@${handle}`)).toBeVisible();

  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("status")).toContainText("Approved");
  expect((await poll(request, flow.device_code)).status).toBe(200);

  await page.goto("/settings/tokens");
  await expect(page.getByText("prxmpt CLI on studio-mac")).toBeVisible();
});

test("denying a code tells the CLI and creates nothing", async ({
  page,
  request,
}) => {
  await signIn(page, { handle: uniqueHandle("deny") });
  const flow = await startLogin(request);
  await page.goto(flow.verification_uri_complete);
  await page.getByRole("button", { name: "Deny" }).click();
  await expect(page.getByRole("status")).toContainText("Denied");
  expect(await poll(request, flow.device_code)).toEqual({
    status: 400,
    body: { error: "access_denied" },
  });
});

test("a used or unknown code says so", async ({ page, request }) => {
  await signIn(page, { handle: uniqueHandle("used") });
  const flow = await startLogin(request);
  await page.goto(flow.verification_uri_complete);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("status")).toContainText("Approved");

  await page.goto(flow.verification_uri_complete);
  await expect(
    page.getByText("This code has expired or was already used"),
  ).toBeVisible();
  await page.goto("/device?code=BBBB-BBBB");
  await expect(
    page.getByText("This code has expired or was already used"),
  ).toBeVisible();
});

test("the code can be typed in by hand", async ({ page, request }) => {
  await signIn(page, { handle: uniqueHandle("type") });
  const flow = await startLogin(request);
  await page.goto("/device");
  await page
    .getByLabel("Code from your terminal")
    .fill(flow.user_code.toLowerCase());
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("user-code")).toHaveText(flow.user_code);
});

test("signed-out visitors are asked to sign in first", async ({
  page,
  request,
}) => {
  const flow = await startLogin(request);
  await page.goto(flow.verification_uri_complete);
  await expect(
    page.getByRole("button", { name: "Sign in with GitHub to continue" }),
  ).toBeVisible();
  await expect(page.getByTestId("user-code")).toHaveText(flow.user_code);
});

test("a new user picks a handle, then comes back to approve", async ({
  page,
  request,
}) => {
  await signIn(page, { handle: null });
  const flow = await startLogin(request);
  await page.goto(flow.verification_uri_complete);
  await expect(page).toHaveURL(/\/onboarding\?next=/);

  await page.getByLabel("Handle").fill(uniqueHandle("new"));
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/\/device\?code=/);
  await expect(page.getByTestId("user-code")).toHaveText(flow.user_code);
});
