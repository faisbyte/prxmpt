// Renders src/app/icon.svg to src/app/favicon.ico (16, 32 and 48 px) and
// src/app/apple-icon.png (180 px). Run `pnpm icons` after changing the SVG.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const svg = readFileSync(`${root}/src/app/icon.svg`, "utf8");

const browser = await chromium.launch();
const page = await browser.newPage();
// Through a canvas, which keeps an alpha channel even when every pixel is
// opaque. Icons inside an .ico must have one.
async function png(source, size) {
  const url = await page.evaluate(
    async ([svg, size]) => {
      const image = new Image(size, size);
      image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      canvas.getContext("2d").drawImage(image, 0, 0, size, size);
      return canvas.toDataURL("image/png");
    },
    [source, size],
  );
  return Buffer.from(url.split(",")[1], "base64");
}
const sizes = [16, 32, 48];
const images = [];
for (const s of sizes) images.push(await png(svg, s));
writeFileSync(`${root}/src/app/apple-icon.png`, await png(svg, 180));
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
