import { describe, expect, test } from "vitest";

import { handleSchema, timezoneSchema } from "./profile";

describe("handleSchema", () => {
  test.each(["ada", "ada-lovelace", "a1", "x".repeat(39)])(
    "accepts %s",
    (h) => {
      expect(handleSchema.safeParse(h).success).toBe(true);
    },
  );

  test("lowercases and trims", () => {
    expect(handleSchema.parse("  Ada ")).toBe("ada");
  });

  test.each([
    ["too short", "a"],
    ["too long", "x".repeat(40)],
    ["leading hyphen", "-ada"],
    ["trailing hyphen", "ada-"],
    ["double hyphen", "ada--l"],
    ["space", "ada l"],
    ["underscore", "ada_l"],
    ["reserved route", "settings"],
    ["reserved route", "api"],
    ["reserved route", "badge"],
  ])("rejects %s: %s", (_why, h) => {
    expect(handleSchema.safeParse(h).success).toBe(false);
  });
});

describe("timezoneSchema", () => {
  test.each(["UTC", "Europe/London", "Australia/Sydney"])(
    "accepts %s",
    (tz) => {
      expect(timezoneSchema.safeParse(tz).success).toBe(true);
    },
  );

  test.each(["Mars/Olympus", "", "GMT+25"])("rejects %s", (tz) => {
    expect(timezoneSchema.safeParse(tz).success).toBe(false);
  });
});
