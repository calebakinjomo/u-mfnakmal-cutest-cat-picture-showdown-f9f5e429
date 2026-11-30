// The Tiniest Yawn — Cutest Cat Picture Showdown (make.fun)
// A ginger kitten caught mid-yawn, drawn entirely in code: vector shapes
// (ellipses, polygons, arcs, strokes) rasterized at 2x supersampling and
// downsampled to 1024x1024. Zero dependencies, stdlib only, fully
// deterministic: fixed constants, no randomness, no timestamps, no tIME
// chunk, zlib level 9. Writes /output/entry.png and self-checks it.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";

const SIZE = 1024; // final image size
const SS = 2; // supersampling factor
const W = SIZE * SS; // working buffer width

type RGB = [number, number, number];

// ---- palette: cream, apricot, honey, soft rose ----
const CREAM: RGB = [255, 246, 232];
const CREAM_DEEP: RGB = [255, 238, 214];
const HONEY: RGB = [246, 217, 168];
const GLOW: RGB = [255, 214, 138];
const FUR: RGB = [242, 166, 90];
const FUR_DEEP: RGB = [224, 138, 60];
const FUR_LIGHT: RGB = [250, 196, 120];
const MUZZLE: RGB = [255, 243, 223];
const PINK: RGB = [246, 168, 160];
const NOSE: RGB = [232, 122, 122];
const TONGUE: RGB = [242, 139, 139];
const MOUTH: RGB = [122, 59, 46];
const BROWN: RGB = [138, 90, 51];
const BLUSH: RGB = [244, 164, 150];
const WHISKER: RGB = [201, 155, 107];
const YARN: RGB = [232, 138, 122];
const YARN_DEEP: RGB = [205, 105, 92];
const CAPTION: RGB = [150, 100, 48];

const buf = new Float32Array(W * W * 3);

function idx(x: number, y: number): number {
  return (y * W + x) * 3;
}

function blend(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= W) return;
  const i = idx(x, y);
  buf[i] = buf[i] * (1 - a) + c[0] * a;
  buf[i + 1] = buf[i + 1] * (1 - a) + c[1] * a;
  buf[i + 2] = buf[i + 2] * (1 - a) + c[2] * a;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ---- background: vertical cream gradient + warm window glow, top-left ----
function paintBackground(): void {
  for (let y = 0; y < W; y++) {
    const t = y / (W - 1);
    const r0 = lerp(CREAM[0], CREAM_DEEP[0], t);
    const g0 = lerp(CREAM[1], CREAM_DEEP[1], t);
    const b0 = lerp(CREAM[2], CREAM_DEEP[2], t);
    for (let x = 0; x < W; x++) {
      const dx = (x - W * 0.16) / W;
      const dy = (y - W * 0.1) / W;
      const d = Math.sqrt(dx * dx + dy * dy);
      const glow = Math.max(0, 1 - d / 0.85);
      const gg = glow * glow * 0.55;
      const i = idx(x, y);
      buf[i] = lerp(r0, GLOW[0], gg);
      buf[i + 1] = lerp(g0, GLOW[1], gg);
      buf[i + 2] = lerp(b0, GLOW[2], gg);
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor((cx - rx) * SS));
  const x1 = Math.min(W - 1, Math.ceil((cx + rx) * SS));
  const y0 = Math.max(0, Math.floor((cy - ry) * SS));
  const y1 = Math.min(W - 1, Math.ceil((cy + ry) * SS));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5) / SS - cy;
    const qy = (dy * dy) / (ry * ry);
    if (qy > 1) continue;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      if ((dx * dx) / (rx * rx) + qy <= 1) blend(x, y, c, a);
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  fillEllipse(cx, cy, r, r, c, a);
}

function fillRotEllipse(cx: number, cy: number, rx: number, ry: number, ang: number, c: RGB, a = 1): void {
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const R = Math.max(rx, ry);
  const x0 = Math.max(0, Math.floor((cx - R) * SS));
  const x1 = Math.min(W - 1, Math.ceil((cx + R) * SS));
  const y0 = Math.max(0, Math.floor((cy - R) * SS));
  const y1 = Math.min(W - 1, Math.ceil((cy + R) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      const dy = (y + 0.5) / SS - cy;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      if ((u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1) blend(x, y, c, a);
    }
  }
}

function pointInPoly(px: number, py: number, pts: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function fillPoly(pts: Array<[number, number]>, c: RGB, a = 1): void {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const bx0 = Math.max(0, Math.floor(x0 * SS));
  const bx1 = Math.min(W - 1, Math.ceil(x1 * SS));
  const by0 = Math.max(0, Math.floor(y0 * SS));
  const by1 = Math.min(W - 1, Math.ceil(y1 * SS));
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      if (pointInPoly((x + 0.5) / SS, (y + 0.5) / SS, pts)) blend(x, y, c, a);
    }
  }
}

function strokeLine(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, a = 1): void {
  const hw = w / 2;
  const x0 = Math.max(0, Math.floor((Math.min(x1, x2) - hw) * SS));
  const x1b = Math.min(W - 1, Math.ceil((Math.max(x1, x2) + hw) * SS));
  const y0 = Math.max(0, Math.floor((Math.min(y1, y2) - hw) * SS));
  const y1b = Math.min(W - 1, Math.ceil((Math.max(y1, y2) + hw) * SS));
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  for (let y = y0; y <= y1b; y++) {
    for (let x = x0; x <= x1b; x++) {
      const px = (x + 0.5) / SS;
      const py = (y + 0.5) / SS;
      let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const ex = px - (x1 + t * dx);
      const ey = py - (y1 + t * dy);
      const d = Math.sqrt(ex * ex + ey * ey);
      if (d <= hw) {
        const edge = Math.min(1, (hw - d) * SS + 0.5);
        blend(x, y, c, a * Math.max(0, Math.min(1, edge)));
      }
    }
  }
}

// Arc stroke: points on a circle of radius r around (cx,cy), angles a0..a1 (radians).
function strokeArc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: RGB, a = 1): void {
  const hw = w / 2;
  const x0 = Math.max(0, Math.floor((cx - r - hw) * SS));
  const x1 = Math.min(W - 1, Math.ceil((cx + r + hw) * SS));
  const y0 = Math.max(0, Math.floor((cy - r - hw) * SS));
  const y1 = Math.min(W - 1, Math.ceil((cy + r + hw) * SS));
  const TAU = Math.PI * 2;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = (x + 0.5) / SS - cx;
      const py = (y + 0.5) / SS - cy;
      const rr = Math.sqrt(px * px + py * py);
      if (Math.abs(rr - r) > hw + 0.75) continue;
      let ang = Math.atan2(py, px);
      if (ang < 0) ang += TAU;
      let lo = a0; let hi = a1;
      if (lo < 0) { lo += TAU; hi += TAU; }
      let ok = ang >= lo && ang <= hi;
      if (!ok && hi > TAU) ok = ang + TAU >= lo && ang + TAU <= hi;
      if (ok) blend(x, y, c, a);
    }
  }
}

// ---- tiny 5x7 bitmap font (only the glyphs the caption needs) ----
const FONT: Record<string, string[]> = {
  "t": ["01110", "00100", "00100", "00100", "00100", "00100", "00110"],
  "h": ["01000", "01000", "01110", "01010", "01010", "01010", "01010"],
  "e": ["01110", "01010", "01111", "01000", "01000", "01010", "01110"],
  "i": ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  "n": ["00000", "00000", "01110", "01010", "01010", "01010", "01010"],
  "s": ["01110", "01010", "01100", "00110", "00010", "01010", "01100"],
  "y": ["01010", "01010", "01010", "00110", "00100", "00100", "00100"],
  "a": ["00000", "00000", "01110", "00010", "01110", "01010", "01110"],
  "w": ["00000", "00000", "01010", "01010", "01010", "01010", "01110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function drawText(text: string, x: number, y: number, scale: number, c: RGB, a: number): void {
  let cx = x;
  for (const ch of text) {
    const g = FONT[ch] ?? FONT[" "];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (g[row][col] === "1") {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              blend(Math.round((cx + col * scale + sx) * SS), Math.round((y + row * scale + sy) * SS), c, a);
            }
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

// ---- the scene: "The Tiniest Yawn" ----
function paintScene(): void {
  paintBackground();

  // soft rug the kitten sits on
  fillEllipse(512, 905, 380, 78, HONEY, 0.55);
  fillEllipse(512, 905, 330, 62, [250, 228, 178], 0.5);

  // tail curling out on the lower left
  strokeArc(300, 880, 120, Math.PI * 0.55, Math.PI * 1.45, 34, FUR_DEEP);
  strokeArc(300, 880, 120, Math.PI * 0.55, Math.PI * 1.45, 20, FUR);

  // body
  fillEllipse(512, 815, 295, 205, FUR);
  fillEllipse(512, 845, 235, 160, FUR_LIGHT, 0.85);
  // belly stripes
  strokeArc(512, 845, 190, Math.PI * 1.15, Math.PI * 1.85, 12, FUR_DEEP, 0.55);
  strokeArc(512, 845, 150, Math.PI * 1.2, Math.PI * 1.8, 10, FUR_DEEP, 0.45);

  // yarn ball at the frame's lower-right edge
  fillCircle(872, 878, 64, YARN);
  fillCircle(872, 878, 64, YARN_DEEP, 0.18);
  strokeArc(872, 878, 46, Math.PI * 0.1, Math.PI * 0.9, 7, YARN_DEEP, 0.8);
  strokeArc(872, 878, 30, Math.PI * 1.1, Math.PI * 1.9, 7, YARN_DEEP, 0.8);
  strokeArc(872, 878, 56, Math.PI * 1.25, Math.PI * 1.75, 6, YARN_DEEP, 0.7);
  // loose strand curling from the ball toward the kitten
  strokeArc(838, 852, 42, Math.PI * 0.95, Math.PI * 1.75, 6, YARN_DEEP, 0.85);

  // raised front paws (behind the head, flanking it)
  fillRotEllipse(312, 668, 66, 108, 0.5, FUR);
  fillRotEllipse(712, 668, 66, 108, -0.5, FUR);
  fillRotEllipse(312, 700, 44, 66, 0.5, MUZZLE, 0.9);
  fillRotEllipse(712, 700, 44, 66, -0.5, MUZZLE, 0.9);
  // toe lines
  strokeLine(292, 640, 300, 690, 5, FUR_DEEP, 0.6);
  strokeLine(322, 632, 322, 686, 5, FUR_DEEP, 0.6);
  strokeLine(702, 632, 702, 686, 5, FUR_DEEP, 0.6);
  strokeLine(732, 640, 724, 690, 5, FUR_DEEP, 0.6);

  // ears (rounded triangles) + pink inner ears
  fillPoly([[296, 318], [352, 128], [478, 252]], FUR);
  fillPoly([[728, 318], [672, 128], [546, 252]], FUR);
  fillCircle(352, 128, 12, FUR);
  fillCircle(672, 128, 12, FUR);
  fillPoly([[330, 292], [362, 178], [446, 246]], PINK);
  fillPoly([[694, 292], [662, 178], [578, 246]], PINK);
  // soft ear shading
  fillEllipse(360, 210, 34, 52, FUR_DEEP, 0.25);
  fillEllipse(664, 210, 34, 52, FUR_DEEP, 0.25);

  // head
  fillEllipse(512, 440, 252, 238, FUR);
  fillEllipse(512, 470, 218, 200, FUR_LIGHT, 0.55);
  // forehead tabby stripes: three short soft strokes
  strokeLine(466, 258, 458, 306, 12, FUR_DEEP, 0.5);
  strokeLine(512, 248, 512, 300, 12, FUR_DEEP, 0.5);
  strokeLine(558, 258, 566, 306, 12, FUR_DEEP, 0.5);

  // muzzle + cheeks
  fillEllipse(512, 552, 152, 96, MUZZLE);
  fillEllipse(372, 548, 52, 34, BLUSH, 0.4);
  fillEllipse(652, 548, 52, 34, BLUSH, 0.4);

  // closed happy eyes: upward arches (happy squeezed-shut)
  strokeArc(408, 470, 44, Math.PI * 1.12, Math.PI * 1.88, 13, BROWN);
  strokeArc(616, 470, 44, Math.PI * 1.12, Math.PI * 1.88, 13, BROWN);
  // tiny happy crease lines above the eyes
  strokeArc(408, 452, 58, Math.PI * 1.25, Math.PI * 1.75, 6, FUR_DEEP, 0.5);
  strokeArc(616, 452, 58, Math.PI * 1.25, Math.PI * 1.75, 6, FUR_DEEP, 0.5);

  // nose: small soft triangle
  fillPoly([[488, 512], [536, 512], [512, 542]], NOSE);
  fillCircle(488, 512, 8, NOSE);
  fillCircle(536, 512, 8, NOSE);
  fillCircle(512, 542, 8, NOSE);

  // the yawn: wide open mouth, pink tongue just visible
  fillEllipse(512, 592, 54, 64, MOUTH);
  fillEllipse(512, 616, 38, 36, TONGUE);
  fillEllipse(512, 600, 20, 12, [248, 168, 168], 0.9);
  strokeLine(512, 596, 512, 636, 4, [214, 110, 110], 0.7);

  // whiskers
  strokeLine(392, 540, 268, 512, 4, WHISKER, 0.85);
  strokeLine(392, 566, 272, 566, 4, WHISKER, 0.85);
  strokeLine(392, 592, 278, 620, 4, WHISKER, 0.85);
  strokeLine(632, 540, 756, 512, 4, WHISKER, 0.85);
  strokeLine(632, 566, 752, 566, 4, WHISKER, 0.85);
  strokeLine(632, 592, 746, 620, 4, WHISKER, 0.85);

  // caption, lower-left corner
  drawText("the tiniest yawn", 56, 946, 3, CAPTION, 1.0);
}

// ---- downsample 2x -> 1024, soft vignette, PNG encode ----
function downsample(): Uint8Array {
  const out = new Uint8Array(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = idx(x * SS + dx, y * SS + dy);
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
        }
      }
      const n = SS * SS;
      const dx = (x - SIZE / 2) / (SIZE / 2);
      const dy = (y - SIZE / 2) / (SIZE / 2);
      const d2 = dx * dx + dy * dy;
      const vig = 1 - 0.10 * Math.max(0, d2 - 0.55);
      const o = (y * SIZE + x) * 3;
      out[o] = Math.max(0, Math.min(255, Math.round((r / n) * vig)));
      out[o + 1] = Math.max(0, Math.min(255, Math.round((g / n) * vig)));
      out[o + 2] = Math.max(0, Math.min(255, Math.round((b / n) * vig)));
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crcData = new Uint8Array(4 + data.length);
  crcData.set(out.subarray(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc32(crcData));
  return out;
}

function encodePNG(rgb: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, SIZE);
  dv.setUint32(4, SIZE);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = new Uint8Array(SIZE * (1 + SIZE * 3));
  for (let y = 0; y < SIZE; y++) {
    raw[y * (1 + SIZE * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * SIZE * 3, (y + 1) * SIZE * 3), y * (1 + SIZE * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}

function main(): void {
  paintScene();
  const rgb = downsample();
  const png = encodePNG(rgb);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  let outPath = join(outDir, "entry.png");
  try {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outPath, png);
  } catch {
    mkdirSync("output", { recursive: true });
    outPath = join("output", "entry.png");
    writeFileSync(outPath, png);
  }
  // self-check: magic bytes, dimensions, size cap
  const back = readFileSync(outPath);
  const magic = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => back[i] === b);
  const dv = new DataView(back.buffer, back.byteOffset, back.byteLength);
  const w = dv.getUint32(16);
  const h = dv.getUint32(20);
  const ok = magic && w === 1024 && h === 1024 && back.length <= 1048576;
  console.log(`wrote ${outPath} ${back.length} bytes, ${w}x${h}, png=${magic}, ok=${ok}`);
  if (!ok) process.exit(1);
}

main();
