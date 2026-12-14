import { expect, test } from "@playwright/test";

import { createToken, realBatches, signIn, sql, uniqueHandle } from "./helpers";

test("the OTLP routes accept real Claude Code batches", async ({
  page,
  request,
}) => {
  const { id } = await signIn(page, { handle: uniqueHandle("otlp") });
  const token = await createToken(id);

  for (const { path, body } of await realBatches()) {
    const res = await request.post(`/api/otlp/v1/${path}`, {
      headers: { authorization: `Bearer ${token}` },
      data: body,
    });
    expect(res.status()).toBe(200);
  }

  const rows =
    await sql`SELECT prompts_substantive, tool_calls FROM daily_activity WHERE user_id = ${id}`;
  expect(rows).toEqual([{ prompts_substantive: 1, tool_calls: 1 }]);
});

test("the OTLP routes refuse requests without a token", async ({ request }) => {
  const res = await request.post("/api/otlp/v1/logs", { data: {} });
  expect(res.status()).toBe(401);
});
