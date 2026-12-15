import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { NPX_COMMAND } from "../../src/lib/cli-constants";
import type { Context } from "./context";
import { main } from "./main";

type Manifest = {
  name: string;
  version: string;
  bin: Record<string, string>;
  publishConfig?: { access?: string };
};

const manifest = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8"),
) as Manifest;

test("is published publicly as @prxmpt/cli, with a prxmpt command", () => {
  expect(manifest.name).toBe("@prxmpt/cli");
  expect(manifest.publishConfig?.access).toBe("public");
  expect(manifest.bin).toEqual({ prxmpt: "dist/prxmpt.mjs" });
  expect(NPX_COMMAND).toBe(`npx ${manifest.name}`);
});

test("--version prints the package's version", async () => {
  const out: string[] = [];
  const ctx = { print: (line = "") => out.push(line) } as unknown as Context;
  expect(await main(["--version"], ctx)).toBe(0);
  expect(out.join("\n").trim()).toBe(manifest.version);
});
