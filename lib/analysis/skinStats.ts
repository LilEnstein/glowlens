import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

/**
 * Skin + lighting analysis (B2, plan §5c). Reads the preview pixels under the
 * skin mask on a small downscaled sample (fast, runs once) and derives the
 * numbers the Auto button turns into a preset. Everything stays client-side.
 */
export interface SkinStats {
  meanLuma: number; // 0..1 average skin brightness
  redness: number; // 0..1 how red/blotchy the skin reads
  variance: number; // 0..1 local unevenness (spots, texture)
  specular: number; // 0..1 fraction of oily/blown highlights
  count: number; // sampled skin pixels (0 = nothing to analyse)
}

export interface LightingStats {
  dirX: number; // -1 (lit from left) .. +1 (lit from right)
  dirY: number; // -1 (lit from below) .. +1 (lit from above)
  shadowClip: number; // 0..1 fraction of skin crushed to shadow
  highlightClip: number; // 0..1 fraction blown out
}

export interface FaceAnalysis {
  skin: SkinStats;
  lighting: LightingStats;
}

const SAMPLE_EDGE = 160;

function unionCenter(faces: NormalizedLandmark[][]): { cx: number; cy: number } {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const f of faces)
    for (const p of f) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

const EMPTY: FaceAnalysis = {
  skin: { meanLuma: 0.5, redness: 0, variance: 0, specular: 0, count: 0 },
  lighting: { dirX: 0, dirY: 0, shadowClip: 0, highlightClip: 0 },
};

export function analyzeFace(
  preview: ImageBitmap,
  mask: HTMLCanvasElement | null,
  faces: NormalizedLandmark[][]
): FaceAnalysis {
  if (!mask || faces.length === 0) return EMPTY;

  const scale = Math.min(1, SAMPLE_EDGE / Math.max(preview.width, preview.height));
  const w = Math.max(1, Math.round(preview.width * scale));
  const h = Math.max(1, Math.round(preview.height * scale));

  const sc = document.createElement("canvas");
  sc.width = w;
  sc.height = h;
  const sctx = sc.getContext("2d", { willReadFrequently: true });
  const mc = document.createElement("canvas");
  mc.width = w;
  mc.height = h;
  const mctx = mc.getContext("2d", { willReadFrequently: true });
  if (!sctx || !mctx) return EMPTY;
  sctx.drawImage(preview, 0, 0, w, h);
  mctx.drawImage(mask, 0, 0, w, h);
  const px = sctx.getImageData(0, 0, w, h).data;
  const mp = mctx.getImageData(0, 0, w, h).data;

  const { cx } = unionCenter(faces);
  const cyCol = cx * w;

  let sum = 0;
  let sumSq = 0;
  let redSum = 0;
  let specular = 0;
  let shadow = 0;
  let highlight = 0;
  let count = 0;
  // left/right (of face center) + top/bottom (of image) luma accumulators
  let lSum = 0;
  let lN = 0;
  let rSum = 0;
  let rN = 0;
  let tSum = 0;
  let tN = 0;
  let bSum = 0;
  let bN = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (mp[i] < 128) continue; // not skin
      const r = px[i] / 255;
      const g = px[i + 1] / 255;
      const b = px[i + 2] / 255;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += l;
      sumSq += l * l;
      redSum += Math.max(0, r - (g + b) * 0.5);
      if (l > 0.85) specular++;
      if (l < 0.15) shadow++;
      if (l > 0.9) highlight++;
      count++;
      if (x < cyCol) {
        lSum += l;
        lN++;
      } else {
        rSum += l;
        rN++;
      }
      if (y < h / 2) {
        tSum += l;
        tN++;
      } else {
        bSum += l;
        bN++;
      }
    }
  }

  if (count === 0) return EMPTY;

  const mean = sum / count;
  const std = Math.sqrt(Math.max(0, sumSq / count - mean * mean));
  const lMean = lN ? lSum / lN : mean;
  const rMean = rN ? rSum / rN : mean;
  const tMean = tN ? tSum / tN : mean;
  const bMean = bN ? bSum / bN : mean;
  const clamp = (v: number, a = -1, z = 1) => Math.max(a, Math.min(z, v));

  return {
    skin: {
      meanLuma: mean,
      redness: clamp(redSum / count / 0.12, 0, 1),
      variance: clamp(std / 0.18, 0, 1),
      specular: specular / count,
      count,
    },
    lighting: {
      dirX: clamp((rMean - lMean) / 0.25),
      dirY: clamp((tMean - bMean) / 0.25),
      shadowClip: shadow / count,
      highlightClip: highlight / count,
    },
  };
}
