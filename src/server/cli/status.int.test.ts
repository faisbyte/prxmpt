import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GET as getStatus } from "~/app/api/cli/status/route";
import { DELETE as revokeToken } from "~/app/api/cli/token/route";
import { db } from "~/server/db";
import { apiTokens, sources } from "~/server/db/schema";
import { resetDb } from "../../../tests/helpers/db";
import {
  addActivity,
  createSource,
  createUser,
} from "../../../tests/helpers/fixtures";
import { callerFor } from "../../../tests/helpers/trpc";

beforeEach(async () => {
  await resetDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-11T12:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

const call = (
  handler: (req: Request) => Promise<Response>,
  token: string,
  method = "GET",
) =>
  handler(
    new Request("http://localhost/api/cli/x", {
      method,
      headers: { authorization: `Bearer ${token}` },
    }),
  );

describe("status", () => {
  test("shows the profile, each source's last event and today's counts", async () => {
    const user = await createUser({ handle: "ana", timezone: "Asia/Tokyo" });
    const { token } = await callerFor(user.id).tokens.create({
      name: "prxmpt CLI on studio-mac",
    });
    const claude = await createSource(user.id, "claude_code");
    await createSource(user.id, "codex");
    // 12:00 UTC is 21:00 in Tokyo on the 11th.
    await addActivity(user.id, claude.id, "2026-03-11", {
      prompts_substantive: 3,
      prompts_short: 2,
      agent_active_min: 42.5,
      agent_sessions: 1,
      tool_calls: 9,
    });
    await addActivity(user.id, claude.id, "2026-03-10", {
      prompts_substantive: 99,
    });
    const synced = new Date("2026-03-11T11:58:00.000Z");
    await db.update(sources).set({ lastSyncedAt: synced });

    const res = await call(getStatus, token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      handle: "ana",
      timezone: "Asia/Tokyo",
      today: "2026-03-11",
      token: "prxmpt CLI on studio-mac",
      sources: [
        {
          kind: "claude_code",
          label: "claude_code",
          lastEventAt: synced.toISOString(),
          today: { prompts: 5, agentMinutes: 42.5, sessions: 1, toolCalls: 9 },
        },
        {
          kind: "codex",
          label: "codex",
          lastEventAt: synced.toISOString(),
          today: { prompts: 0, agentMinutes: 0, sessions: 0, toolCalls: 0 },
        },
      ],
    });
  });

  test("a user without a handle gets a null handle", async () => {
    const user = await createUser({ handle: null });
    const { token } = await callerFor(user.id).tokens.create({ name: "cli" });
    const body = (await (await call(getStatus, token)).json()) as {
      handle: string | null;
      sources: unknown[];
    };
    expect(body.handle).toBeNull();
    expect(body.sources).toEqual([]);
  });
});

describe("revoking the CLI's own token", () => {
  test("revokes only the token that made the request", async () => {
    const user = await createUser();
    const caller = callerFor(user.id);
    const { token } = await caller.tokens.create({ name: "cli" });
    await caller.tokens.create({ name: "other" });

    const res = await call(revokeToken, token, "DELETE");
    expect(res.status).toBe(204);
    const rows = await db.select().from(apiTokens).orderBy(apiTokens.name);
    expect(rows.map((r) => [r.name, r.revokedAt !== null])).toEqual([
      ["cli", true],
      ["other", false],
    ]);
    expect((await call(getStatus, token)).status).toBe(401);
  });

  test("an unknown token gets 401", async () => {
    expect((await call(revokeToken, "prxmpt_nope", "DELETE")).status).toBe(401);
  });
});
