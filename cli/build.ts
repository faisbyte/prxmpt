// Bundles the CLI into one dependency-free file, cli/dist/prxmpt.mjs, so
// `npx @prxmpt/cli` installs nothing else. Left unminified so anyone can read
// exactly what it does before running it.

import { chmodSync } from "node:fs";

import { build } from "esbuild";

const outfile = new URL("./dist/prxmpt.mjs", import.meta.url).pathname;

await build({
  entryPoints: [new URL("./src/bin.ts", import.meta.url).pathname],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  banner: { js: "#!/usr/bin/env node" },
  legalComments: "inline",
});
chmodSync(outfile, 0o755);
console.log(`Built ${outfile}`);
