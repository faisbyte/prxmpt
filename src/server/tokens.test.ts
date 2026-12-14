import { expect, test } from "vitest";

import { generateToken, hashToken, parseBearer } from "./tokens";

test("tokens are prefixed, long and unique", () => {
  const a = generateToken();
  const b = generateToken();
  expect(a.token).toMatch(/^prxmpt_[A-Za-z0-9_-]{43}$/);
  expect(a.token).not.toBe(b.token);
});

test("the hash is SHA-256 hex of the token and never the token itself", () => {
  const { token, hash } = generateToken();
  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  expect(hash).toBe(hashToken(token));
  expect(hash).not.toContain(token.slice(4));
});

test.each([
  ["Bearer prxmpt_abc", "prxmpt_abc"],
  ["bearer prxmpt_abc", "prxmpt_abc"],
  ["Bearer   prxmpt_abc  ", "prxmpt_abc"],
  ["Basic prxmpt_abc", null],
  ["prxmpt_abc", null],
  ["Bearer ", null],
  [null, null],
])("parseBearer(%j) is %j", (header, expected) => {
  expect(parseBearer(header)).toBe(expected);
});
