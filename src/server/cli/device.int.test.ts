import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { POST as startFlow } from "~/app/api/cli/device/code/route";
import { POST as pollToken } from "~/app/api/cli/device/token/route";
import { GET as getStatus } from "~/app/api/cli/status/route";
import { db } from "~/server/db";
import { apiTokens, deviceAuthorizations } from "~/server/db/schema";
import { DEVICE_CODE_TTL_SECONDS } from "~/server/cli/device";
import { resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import { callerFor } from "../../../tests/helpers/trpc";

beforeEach(async () => {
  await resetDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-11T12:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

const post = (handler: (req: Request) => Promise<Response>, body: unknown) =>
  handler(
    new Request("http://localhost/api/cli/device", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

type Started = {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
};

async function start(deviceName = "studio-mac") {
  const res = await post(startFlow, { device_name: deviceName });
  expect(res.status).toBe(200);
  return (await res.json()) as Started;
}

const poll = async (deviceCode: string) => {
  const res = await post(pollToken, { device_code: deviceCode });
  return {
    status: res.status,
    body: (await res.json()) as Record<string, string>,
  };
};

describe("device authorization", () => {
  test("starting gives a short user code, a long device code and the page to approve on", async () => {
    const flow = await start();
    expect(flow.user_code).toMatch(
      /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/,
    );
    expect(flow.device_code.length).toBeGreaterThanOrEqual(40);
    expect(flow.verification_uri).toBe("http://localhost/device");
    expect(flow.verification_uri_complete).toBe(
      `http://localhost/device?code=${flow.user_code}`,
    );
    expect(flow.expires_in).toBe(DEVICE_CODE_TTL_SECONDS);
    expect(flow.interval).toBe(5);
  });

  test("the device code is stored only as a hash", async () => {
    const flow = await start();
    const [row] = await db.select().from(deviceAuthorizations);
    expect(JSON.stringify(row)).not.toContain(flow.device_code);
  });

  test("polling before anyone approves says pending", async () => {
    const flow = await start();
    expect(await poll(flow.device_code)).toEqual({
      status: 400,
      body: { error: "authorization_pending" },
    });
  });

  test("an approved code gives a token named after the device, which works", async () => {
    const user = await createUser();
    const flow = await start("studio-mac");
    const caller = callerFor(user.id);

    expect(await caller.device.lookup({ userCode: flow.user_code })).toEqual({
      deviceName: "studio-mac",
    });
    await caller.device.decide({ userCode: flow.user_code, approve: true });

    const { status, body } = await poll(flow.device_code);
    expect(status).toBe(200);
    expect(body.token_type).toBe("bearer");
    expect(body.access_token).toMatch(/^prxmpt_/);

    const tokens = await caller.tokens.list();
    expect(tokens).toHaveLength(1);
    expect(tokens[0]!.name).toBe("prxmpt CLI on studio-mac");

    const res = await getStatus(
      new Request("http://localhost/api/cli/status", {
        headers: { authorization: `Bearer ${body.access_token}` },
      }),
    );
    expect(res.status).toBe(200);
  });

  test("user codes are matched without regard to case or the hyphen", async () => {
    const user = await createUser();
    const flow = await start();
    const loose = flow.user_code.replace("-", "").toLowerCase();
    await callerFor(user.id).device.decide({ userCode: loose, approve: true });
    expect((await poll(flow.device_code)).status).toBe(200);
  });

  test("a denied code says access_denied and creates no token", async () => {
    const user = await createUser();
    const flow = await start();
    await callerFor(user.id).device.decide({
      userCode: flow.user_code,
      approve: false,
    });
    expect(await poll(flow.device_code)).toEqual({
      status: 400,
      body: { error: "access_denied" },
    });
    expect(await db.select().from(apiTokens)).toHaveLength(0);
  });

  test("an expired code can't be approved and polling says expired_token", async () => {
    const user = await createUser();
    const flow = await start();
    vi.setSystemTime(Date.now() + (DEVICE_CODE_TTL_SECONDS + 1) * 1000);

    await expect(
      callerFor(user.id).device.lookup({ userCode: flow.user_code }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      callerFor(user.id).device.decide({
        userCode: flow.user_code,
        approve: true,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await poll(flow.device_code)).toEqual({
      status: 400,
      body: { error: "expired_token" },
    });
  });

  test("an approved code gives out one token only", async () => {
    const user = await createUser();
    const flow = await start();
    await callerFor(user.id).device.decide({
      userCode: flow.user_code,
      approve: true,
    });
    const [first, second] = await Promise.all([
      poll(flow.device_code),
      poll(flow.device_code),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 400]);
    const failed = first.status === 400 ? first : second;
    expect(failed.body).toEqual({ error: "invalid_grant" });
    expect(await db.select().from(apiTokens)).toHaveLength(1);
  });

  test("a code can be decided once: a second approval or a later denial fails", async () => {
    const user = await createUser();
    const other = await createUser();
    const flow = await start();
    await callerFor(user.id).device.decide({
      userCode: flow.user_code,
      approve: true,
    });
    await expect(
      callerFor(other.id).device.decide({
        userCode: flow.user_code,
        approve: true,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      callerFor(user.id).device.decide({
        userCode: flow.user_code,
        approve: false,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const [row] = await db.select().from(deviceAuthorizations);
    expect(row!.userId).toBe(user.id);
  });

  test("an unknown device code says invalid_grant", async () => {
    expect(await poll("nope")).toEqual({
      status: 400,
      body: { error: "invalid_grant" },
    });
  });

  test("a revoked token stops working", async () => {
    const user = await createUser();
    const flow = await start();
    await callerFor(user.id).device.decide({
      userCode: flow.user_code,
      approve: true,
    });
    const { body } = await poll(flow.device_code);
    const [token] = await db.select().from(apiTokens);
    await callerFor(user.id).tokens.revoke({ id: token!.id });

    const res = await getStatus(
      new Request("http://localhost/api/cli/status", {
        headers: { authorization: `Bearer ${body.access_token}` },
      }),
    );
    expect(res.status).toBe(401);
  });

  test("signed-out visitors can't look up or decide codes", async () => {
    const flow = await start();
    await expect(
      callerFor(null).device.lookup({ userCode: flow.user_code }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      callerFor(null).device.decide({
        userCode: flow.user_code,
        approve: true,
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  test("device names are trimmed, shortened and stripped of control characters", async () => {
    const user = await createUser();
    const flow = await start(`  bad\u0007name${"x".repeat(100)}  `);
    const { deviceName } = await callerFor(user.id).device.lookup({
      userCode: flow.user_code,
    });
    expect(deviceName).toBe(`badname${"x".repeat(41)}`);
    expect(deviceName).toHaveLength(48);
  });

  test("a missing device name is refused", async () => {
    const res = await post(startFlow, {});
    expect(res.status).toBe(400);
  });

  test("expired codes are pruned when a new flow starts", async () => {
    await start();
    vi.setSystemTime(Date.now() + 2 * 86_400_000);
    await start();
    const rows = await db.select().from(deviceAuthorizations);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });
});
