import { describe, expect, test } from "vitest";

import { addDays, localDateOf } from "./dates";

describe("addDays", () => {
  test("crosses month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("localDateOf", () => {
  const instant = new Date("2026-03-10T23:30:00Z");

  test("uses the given time zone, not UTC", () => {
    expect(localDateOf(instant, "UTC")).toBe("2026-03-10");
    expect(localDateOf(instant, "Australia/Sydney")).toBe("2026-03-11");
    expect(
      localDateOf(new Date("2026-03-10T03:00:00Z"), "America/Los_Angeles"),
    ).toBe("2026-03-09");
  });

  test("handles half-hour offsets", () => {
    expect(localDateOf(new Date("2026-03-10T18:45:00Z"), "Asia/Kolkata")).toBe(
      "2026-03-11",
    );
  });
});
