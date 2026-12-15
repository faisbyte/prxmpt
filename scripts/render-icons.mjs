// Renders src/app/icon.svg to src/app/favicon.ico (16, 32 and 48 px) and
// src/app/apple-icon.png (180 px). Run `pnpm icons` after changing the SVG.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const svg = readFileSync(`${root}/src/app/icon.svg`, "utf8");
// iOS rounds the corners itself and fills transparency with black, so the
// touch icon is the same tile without its own rounding.
const square = svg.replace(' rx="7"', "");

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(source, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block}</style>` +
      source.replace(
        /width="32" height="32"/,
        `width="${size}" height="${size}"`,
      ),
  );
  return page.screenshot({ omitBackground: true });
}
const sizes = [16, 32, 48];
const images = [];
for (const s of sizes) images.push(await png(svg, s));
writeFileSync(`${root}/src/app/apple-icon.png`, await png(square, 180));
await browser.close();

// ICO: a 6-byte header, a 16-byte entry per image, then the PNGs as they are.
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const e = 6 + i * 16;
  header[e] = s;
  header[e + 1] = s;
  header.writeUInt16LE(1, e + 4); // colour planes
  header.writeUInt16LE(32, e + 6); // bits per pixel
  header.writeUInt32LE(images[i].length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += images[i].length;
});
writeFileSync(
  `${root}/src/app/favicon.ico`,
  Buffer.concat([header, ...images]),
);
