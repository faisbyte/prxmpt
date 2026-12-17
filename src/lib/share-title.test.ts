import { expect, test } from "vitest";

import { TITLE_WIDTH, titleSize } from "./share-title";

/** Roughly how wide text is, in the share image's headline face. */
const width = (text: string, size: number) => text.length * size * 0.53;

test.each(["Ada", "Noor Haddad", "Theo Lindqvist"])(
  "%s fits on one line",
  (name) => {
    expect(width(name, titleSize(name))).toBeLessThanOrEqual(TITLE_WIDTH);
    expect(titleSize(name)).toBeGreaterThan(80);
  },
);

test("a long title takes two smaller lines", () => {
  const title = "Your year in prompts and agent minutes";
  const size = titleSize(title);
  expect(size).toBeLessThanOrEqual(76);
  expect(width(title, size)).toBeLessThanOrEqual(TITLE_WIDTH * 2);
});

test("a long handle, which can't wrap, still fits", () => {
  const handle = `@${"w".repeat(39)}`;
  expect(width(handle, titleSize(handle))).toBeLessThanOrEqual(TITLE_WIDTH);
});
