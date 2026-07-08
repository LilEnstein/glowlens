// Generate the shipped cinematic 3D-LUTs (M4) as real PNG assets.
//
// Each LUT is a 64³ colour cube stored in a 512×512 image: an 8×8 grid of
// 64×64 cells. Cell (cellX,cellY) holds the blue slice b = cellY*8 + cellX;
// within a cell x→red, y→green (top-left origin). This is the classic tiled
// layout the runtime shader (lib/gl/shaders/lut.ts) samples — see that file for
// the matching lookup maths. Writing identity (out = in) yields a no-op LUT.
//
// Deterministic + committed to public/luts/, so this only needs re-running when
// a look changes or a new one is added: `node scripts/generate-luts.mjs`.
// A minimal PNG encoder (truecolor 8-bit, filter 0) keeps it dependency-free.
import { deflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public/luts");

const SIZE = 512;
const CUBE = 64; // 64³
const CELLS = 8; // 8×8 grid of cells (8*8 = 64 blue slices)

// ── tiny colour helpers (all operate on 0..1 rgb) ──────────────────────────
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Contrast around mid-grey. amount > 0 = more contrast. */
function contrast(c, amount) {
  return c.map((x) => clamp01((x - 0.5) * (1 + amount) + 0.5));
}
/** Lift shadows / roll off highlights for a faded film curve. */
function fade(c, lift) {
  return c.map((x) => clamp01(lift + x * (1 - lift)));
}
/** Saturation around luma. amount −1..+ */
function saturate(c, amount) {
  const l = luma(c[0], c[1], c[2]);
  return c.map((x) => clamp01(lerp(l, x, 1 + amount)));
}
/** Split-tone: tint shadows toward `sh`, highlights toward `hi` (each rgb). */
function splitTone(c, sh, hi, strength) {
  const l = luma(c[0], c[1], c[2]);
  const t = smooth(l);
  return c.map((x, i) => {
    const target = lerp(sh[i], hi[i], t);
    return clamp01(lerp(x, x * (0.5 + target), strength));
  });
}
const smooth = (t) => t * t * (3 - 2 * t);

// ── the six shipped looks (ids must match lib/luts.ts) ─────────────────────
const LOOKS = [
  {
    id: "teal-orange",
    name: "Teal & Orange",
    fn: (c) => {
      c = contrast(c, 0.18);
      c = splitTone(c, [0.7, 1.0, 1.1], [1.15, 1.0, 0.75], 0.5);
      return saturate(c, 0.12);
    },
  },
  {
    id: "film-warm",
    name: "Film Warm",
    fn: (c) => {
      c = fade(c, 0.04);
      c = [clamp01(c[0] * 1.06 + 0.02), c[1], clamp01(c[2] * 0.94)];
      c = contrast(c, 0.08);
      return saturate(c, 0.05);
    },
  },
  {
    id: "moody-dark",
    name: "Moody Dark",
    fn: (c) => {
      c = contrast(c, 0.14);
      c = [clamp01(c[0] * 0.96), c[1], clamp01(c[2] * 1.06 + 0.01)];
      c = c.map((x) => clamp01(x * (0.86 + 0.14 * smooth(luma(...c)))));
      return saturate(c, -0.15);
    },
  },
  {
    id: "clean-bright",
    name: "Clean Bright",
    fn: (c) => {
      c = c.map((x) => clamp01(x * 1.05 + 0.015));
      c = contrast(c, 0.05);
      return saturate(c, 0.1);
    },
  },
  {
    id: "vintage-fade",
    name: "Vintage Fade",
    fn: (c) => {
      c = fade(c, 0.1);
      c = contrast(c, -0.08);
      c = [clamp01(c[0] * 1.04 + 0.01), clamp01(c[1] * 1.01), clamp01(c[2] * 0.9)];
      return saturate(c, -0.1);
    },
  },
  {
    id: "bw-soft",
    name: "B&W Soft",
    fn: (c) => {
      const l = clamp01(luma(c[0], c[1], c[2]) * 1.02);
      const s = clamp01((l - 0.5) * 1.06 + 0.5);
      return [s, s, s];
    },
  },
];

// ── PNG encoder (truecolor RGB, 8-bit, filter type 0) ──────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const typeBuf = Buffer.from(type, "latin1");
  const body = Buffer.concat([typeBuf, data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(width, height, rgb) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolor
  // 10,11,12 = compression/filter/interlace = 0
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function bakeLut(fn) {
  const rgb = Buffer.alloc(SIZE * SIZE * 3);
  for (let py = 0; py < SIZE; py++) {
    const cellY = Math.floor(py / CUBE);
    const gy = py - cellY * CUBE;
    for (let px = 0; px < SIZE; px++) {
      const cellX = Math.floor(px / CUBE);
      const rx = px - cellX * CUBE;
      const b = (cellY * CELLS + cellX) / (CUBE - 1);
      const r = rx / (CUBE - 1);
      const g = gy / (CUBE - 1);
      const [or, og, ob] = fn([r, g, b]);
      const i = (py * SIZE + px) * 3;
      rgb[i] = Math.round(clamp01(or) * 255);
      rgb[i + 1] = Math.round(clamp01(og) * 255);
      rgb[i + 2] = Math.round(clamp01(ob) * 255);
    }
  }
  return encodePng(SIZE, SIZE, rgb);
}

await mkdir(outDir, { recursive: true });
for (const look of LOOKS) {
  const png = bakeLut(look.fn);
  await writeFile(path.join(outDir, `${look.id}.png`), png);
  console.log(`[generate-luts] wrote ${look.id}.png (${(png.length / 1024).toFixed(1)} KB)`);
}
// Manifest for contributors (spec §4.4). The app imports lib/luts.ts (kept in
// sync with this list); adding a preset = a PNG here + one line there.
const manifest = {
  format: { image: SIZE, cube: CUBE, layout: "tiled-8x8-blue-major" },
  luts: LOOKS.map((l) => ({ id: l.id, name: l.name, file: `${l.id}.png` })),
};
await writeFile(path.join(outDir, "luts.json"), JSON.stringify(manifest, null, 2));
console.log(`[generate-luts] done — ${LOOKS.length} LUTs + luts.json in public/luts/`);
