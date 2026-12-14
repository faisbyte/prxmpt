import { expect, test } from "vitest";

import { generateToken, hashToken, parseBearer } from "./tokens";

test("tokens are prefixed, long and unique", () => {
  const a = generateToken();
  const b = generateToken();
  expect(a.token).toMatch(/^aiu_[A-Za-z0-9_-]{43}$/);
  expect(a.token).not.toBe(b.token);
});

test("the hash is SHA-256 hex of the token and never the token itself", () => {
  const { token, hash } = generateToken();
  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  expect(hash).toBe(hashToken(token));
  expect(hash).not.toContain(token.slice(4));
});

test.each([
  ["Bearer aiu_abc", "aiu_abc"],
  ["bearer aiu_abc", "aiu_abc"],
  ["Bearer   aiu_abc  ", "aiu_abc"],
  ["Basic aiu_abc", null],
  ["aiu_abc", null],
  ["Bearer ", null],
  [null, null],
])("parseBearer(%j) is %j", (header, expected) => {
  expect(parseBearer(header)).toBe(expected);
});
