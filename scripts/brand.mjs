// Draws the bitmap brand files from public/brand: favicon.ico, the touch icon and the share image.
// Run `node scripts/brand.mjs` after changing an SVG there. See docs/brand.md.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const file = (name) => new URL(`../public/${name}`, import.meta.url);
const dataUrl = (name) => `data:image/svg+xml;base64,${readFileSync(file(name)).toString("base64")}`;

const browser = await chromium.launch();
async function draw({ art, height, radius = 0, size: [width, tall] }) {
  const page = await browser.newPage({ viewport: { width, height: tall } });
  await page.setContent(`<style>
    body { margin: 0 }
    div { display: grid; place-items: center; height: ${tall}px; background: #fff; border-radius: ${radius}px }
    img { display: block; height: ${height}px }
  </style><div><img src="${dataUrl(art)}"></div>`);
  await page.locator("img").evaluate((image) => image.decode());
  const png = await page.screenshot({ omitBackground: true });
  await page.close();
  return png;
}

// Heights are multiples of 8, so that every bar and gap is a whole number of pixels.
const tile = await draw({ art: "brand/mark.svg", height: 24, radius: 6, size: [32, 32] });
writeFileSync(file("apple-touch-icon.png"), await draw({ art: "brand/mark.svg", height: 96, size: [180, 180] }));
writeFileSync(file("brand/share.png"), await draw({ art: "brand/logo.svg", height: 120, size: [1200, 630] }));
await browser.close();

// An .ico file is a 6-byte header, one 16-byte entry per picture, then the PNG.
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(1, 4);
head.writeUInt8(32, 6);
head.writeUInt8(32, 7);
head.writeUInt16LE(1, 10);
head.writeUInt16LE(32, 12);
head.writeUInt32LE(tile.length, 14);
head.writeUInt32LE(22, 18);
writeFileSync(file("favicon.ico"), Buffer.concat([head, tile]));
