// Generates the PWA icons (PNG) with nothing but Node's zlib: a rounded blue square and a white speech bubble.
// Run: npm run icons   (writes public/icons/*.png and the SVG source)
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "public", "icons");
mkdirSync(outDir, { recursive: true });

const BLUE = [37, 99, 235];
const WHITE = [255, 255, 255];

function crc32(buf) {
  if (typeof zlib.crc32 === "function") return zlib.crc32(buf) >>> 0;
  let c;
  const table = [];
  for (let n = 0; n < 256; n += 1) {
    c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Signed distance helpers (in unit coordinates, 0..1).
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}
function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}
function sdTriangle(px, py, a, b, c) {
  // inside test via barycentric sign; returns negative inside, positive distance-ish outside
  const sign = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
  const p = [px, py];
  const d1 = sign(p, a, b);
  const d2 = sign(p, b, c);
  const d3 = sign(p, c, a);
  const inside = !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  return inside ? -0.01 : 0.01;
}

/** Coverage of a shape at a pixel, from its signed distance (soft edge about one pixel wide). */
function coverage(d, px) {
  return Math.min(1, Math.max(0, 0.5 - d / px));
}

function render(size, { maskable }) {
  const rgba = Buffer.alloc(size * size * 4);
  const px = 1 / size;
  // Maskable icons need the artwork inside the central 80%; plain icons use a rounded square.
  const pad = maskable ? 0.0 : 0.04;
  const radius = maskable ? 0.0 : 0.22;
  const scale = maskable ? 0.72 : 0.9;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      let bg = maskable ? 1 : coverage(sdRoundRect(u, v, 0.5, 0.5, 0.5 - pad, 0.5 - pad, radius), px);
      // speech bubble: rounded rect + tail triangle + three dots knocked out
      const bx = 0.5;
      const by = 0.47;
      const bw = 0.33 * scale;
      const bh = 0.24 * scale;
      let bubble = coverage(sdRoundRect(u, v, bx, by, bw, bh, 0.09 * scale), px);
      const tail = sdTriangle(
        u,
        v,
        [bx - 0.16 * scale, by + bh - 0.02],
        [bx - 0.02 * scale, by + bh - 0.02],
        [bx - 0.22 * scale, by + bh + 0.16 * scale],
      );
      bubble = Math.max(bubble, coverage(tail, px * 1.5));
      let dots = 0;
      for (const dx of [-0.13, 0, 0.13]) dots = Math.max(dots, coverage(sdCircle(u, v, bx + dx * scale, by, 0.045 * scale), px));
      const white = Math.max(0, bubble - dots);
      const i = (y * size + x) * 4;
      const r = BLUE[0] * (1 - white) + WHITE[0] * white;
      const g = BLUE[1] * (1 - white) + WHITE[1] * white;
      const b = BLUE[2] * (1 - white) + WHITE[2] * white;
      rgba[i] = Math.round(r);
      rgba[i + 1] = Math.round(g);
      rgba[i + 2] = Math.round(b);
      rgba[i + 3] = Math.round(255 * bg);
      if (bg === 0) {
        rgba[i] = 0;
        rgba[i + 1] = 0;
        rgba[i + 2] = 0;
      }
    }
  }
  return encodePng(size, size, rgba);
}

function renderBadge(size) {
  // Monochrome badge (Android status bar): white bubble on transparent.
  const rgba = Buffer.alloc(size * size * 4);
  const px = 1 / size;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      let a = coverage(sdRoundRect(u, v, 0.5, 0.45, 0.4, 0.3, 0.12), px);
      a = Math.max(a, coverage(sdTriangle(u, v, [0.3, 0.72], [0.48, 0.72], [0.22, 0.95]), px * 1.5));
      const i = (y * size + x) * 4;
      rgba[i] = 255;
      rgba[i + 1] = 255;
      rgba[i + 2] = 255;
      rgba[i + 3] = Math.round(255 * a);
    }
  }
  return encodePng(size, size, rgba);
}

writeFileSync(join(outDir, "icon-192.png"), render(192, { maskable: false }));
writeFileSync(join(outDir, "icon-512.png"), render(512, { maskable: false }));
writeFileSync(join(outDir, "maskable-512.png"), render(512, { maskable: true }));
writeFileSync(join(outDir, "badge-96.png"), renderBadge(96));
writeFileSync(
  join(outDir, "icon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="4" y="4" width="92" height="92" rx="22" fill="#2563eb"/><path d="M50 25c-16 0-29 9-29 21 0 6 4 12 10 16l-6 13 16-8c3 .6 6 .9 9 .9 16 0 29-9 29-21S66 25 50 25z" fill="#fff"/><circle cx="38" cy="46" r="4" fill="#2563eb"/><circle cx="50" cy="46" r="4" fill="#2563eb"/><circle cx="62" cy="46" r="4" fill="#2563eb"/></svg>`,
);
createRequire(import.meta.url);
console.log("icons written to", outDir);
