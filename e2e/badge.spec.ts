import { expect, test } from "@playwright/test";

import { createToken, realBatches, signIn, uniqueHandle } from "./helpers";

test("the README badge is an SVG of the user's graph", async ({
  page,
  request,
}) => {
  const handle = uniqueHandle("badge");
  const { id } = await signIn(page, { handle });
  const token = await createToken(id);
  for (const { path, body } of await realBatches()) {
    await request.post(`/api/otlp/v1/${path}`, {
      headers: { authorization: `Bearer ${token}` },
      data: body,
    });
  }

  const res = await request.get(`/badge/${handle}.svg`);

  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("image/svg+xml");
  const svg = await res.text();
  expect(svg).toContain(`@${handle}`);
  expect(svg).toMatch(/self-reported/i);
  expect(svg).toMatch(/<path class="y" d="M[^"]+"/);
  expect(svg).not.toMatch(/<script|href=|@font-face/);
});

test("an unknown badge is a 404", async ({ request }) => {
  expect((await request.get("/badge/nobody-here-at-all.svg")).status()).toBe(
    404,
  );
});
