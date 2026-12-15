import { describe, expect, test } from "vitest";

import { deviceReturnPath, formatUserCode, parseUserCode } from "./user-code";

describe("parseUserCode", () => {
  test.each([
    ["WDJB-MJHT", "WDJBMJHT"],
    ["wdjb-mjht", "WDJBMJHT"],
    [" wdjb mjht ", "WDJBMJHT"],
  ])("%s reads as %s", (input, code) => {
    expect(parseUserCode(input)).toBe(code);
  });

  test.each(["", "WDJB", "WDJB-MJHT-X", "WDJB-MJH1", "AEIO-UAEI"])(
    "%s is not a code",
    (input) => {
      expect(parseUserCode(input)).toBeNull();
    },
  );
});

test("formatUserCode puts the hyphen back", () => {
  expect(formatUserCode("WDJBMJHT")).toBe("WDJB-MJHT");
});

describe("deviceReturnPath", () => {
  test("allows only the device page with a code", () => {
    expect(deviceReturnPath("/device?code=WDJB-MJHT")).toBe(
      "/device?code=WDJB-MJHT",
    );
  });

  test.each([
    undefined,
    "//evil.example/device?code=WDJB-MJHT",
    "https://evil.example/device?code=WDJB-MJHT",
    "/device?code=WDJB-MJHT&next=//evil.example",
    "/settings",
    "/\\evil.example",
  ])("refuses %s", (next) => {
    expect(deviceReturnPath(next)).toBeNull();
  });
});
