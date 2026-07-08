import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import {
  LEFT_BROW,
  LEFT_EYE,
  LEFT_IRIS,
  RIGHT_BROW,
  RIGHT_EYE,
  RIGHT_IRIS,
  lipRings,
  traceRing,
} from "./landmarkRings";

/**
 * Landmark-derived facial part masks (B1). These are the fine regions the
 * segmenter can't give — lips, eye openings, irises, brows, cheeks — packed into
 * three RGB textures that the enhancement (B3) and makeup (B4) passes read.
 * White = the part is present at that pixel.
 *
 *   partsA:  R lips-flesh   G eye-opening   B iris
 *   partsB:  R cheeks       G brows         B teeth
 *   partsC:  R lid (eyeshadow)   G lash-line (eyeliner)   B —
 *
 * Only R/G/B carry data — alpha is kept at 255 because a canvas with partial
 * alpha can come back premultiplied when uploaded as a texture (the classic
 * trap). Union across all faces (effects apply uniformly), preview resolution,
 * uploaded raw so uv aligns with the image (same as the skin mask).
 */
export interface PartMasks {
  partsA: HTMLCanvasElement;
  partsB: HTMLCanvasElement;
  partsC: HTMLCanvasElement;
}

// Stable landmark indices for cheek placement.
const R_EYE_OUTER = 33;
const L_EYE_OUTER = 263;
const R_MOUTH = 61;
const L_MOUTH = 291;

function blank(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Không tạo được canvas cho part mask.");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#fff";
  return [c, ctx];
}

function feathered(
  src: HTMLCanvasElement,
  w: number,
  h: number,
  px: number
): HTMLCanvasElement {
  if (px <= 0) return src;
  const o = document.createElement("canvas");
  o.width = w;
  o.height = h;
  const ctx = o.getContext("2d");
  if (!ctx) return src;
  ctx.filter = `blur(${px}px)`;
  ctx.drawImage(src, 0, 0);
  return o;
}

/** Pack the red channel of up to three grayscale canvases into one RGB canvas. */
function pack(
  w: number,
  h: number,
  r: HTMLCanvasElement,
  g: HTMLCanvasElement,
  b: HTMLCanvasElement | null
): HTMLCanvasElement {
  const read = (c: HTMLCanvasElement | null) => {
    if (!c) return null;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    return ctx ? ctx.getImageData(0, 0, w, h).data : null;
  };
  const rd = read(r);
  const gd = read(g);
  const bd = read(b);
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const octx = out.getContext("2d");
  if (!octx) throw new Error("Không tạo được canvas pack cho part mask.");
  const img = octx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    img.data[i * 4] = rd ? rd[i * 4] : 0;
    img.data[i * 4 + 1] = gd ? gd[i * 4] : 0;
    img.data[i * 4 + 2] = bd ? bd[i * 4] : 0;
    img.data[i * 4 + 3] = 255; // keep opaque (avoid premultiplied-upload trap)
  }
  octx.putImageData(img, 0, 0);
  return out;
}

export function buildPartMasks(
  faces: NormalizedLandmark[][],
  width: number,
  height: number
): PartMasks {
  const soft = Math.max(1, Math.round(Math.max(width, height) * 0.004));
  const [lipsC, lipsX] = blank(width, height);
  const [eyesC, eyesX] = blank(width, height);
  const [irisC, irisX] = blank(width, height);
  const [teethC, teethX] = blank(width, height);
  const [cheeksC, cheeksX] = blank(width, height);
  const [browsC, browsX] = blank(width, height);
  const [lidC, lidX] = blank(width, height);
  const [lashC, lashX] = blank(width, height);

  // Pixel bbox of a landmark ring.
  const ringBox = (ring: readonly number[], face: NormalizedLandmark[]) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const idx of ring) {
      const x = face[idx].x * width;
      const y = face[idx].y * height;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  };

  for (const face of faces) {
    // lips flesh = outer lip fill minus inner mouth
    const { outer, inner } = lipRings(face);
    traceRing(lipsX, outer, face, width, height);
    lipsX.fill();
    if (inner) {
      lipsX.save();
      lipsX.globalCompositeOperation = "destination-out";
      traceRing(lipsX, inner, face, width, height);
      lipsX.fill();
      lipsX.restore();
      // teeth / inner mouth
      traceRing(teethX, inner, face, width, height);
      teethX.fill();
    }

    // eye openings + irises
    for (const ring of [LEFT_EYE, RIGHT_EYE]) {
      traceRing(eyesX, ring, face, width, height);
      eyesX.fill();
    }
    for (const ring of [LEFT_IRIS, RIGHT_IRIS]) {
      traceRing(irisX, ring, face, width, height);
      irisX.fill();
    }

    // eyeshadow lid: a crescent above each eye (ellipse minus the eye opening
    // minus the region below the lash line). eyeliner: a stroke on the eye ring.
    for (const ring of [LEFT_EYE, RIGHT_EYE]) {
      const box = ringBox(ring, face);
      const ew = box.maxX - box.minX;
      const eh = box.maxY - box.minY;
      lidX.save();
      lidX.beginPath();
      lidX.ellipse(box.cx, box.cy - eh * 0.15, ew * 0.62, eh * 1.15, 0, 0, Math.PI * 2);
      lidX.fill();
      // carve out the eyeball and everything below the eye centre
      lidX.globalCompositeOperation = "destination-out";
      traceRing(lidX, ring, face, width, height);
      lidX.fill();
      lidX.fillRect(box.minX - ew, box.cy + eh * 0.1, ew * 3, eh * 3);
      lidX.restore();

      // eyeliner: thin stroke following the eye contour
      lashX.save();
      lashX.strokeStyle = "#fff";
      lashX.lineWidth = Math.max(1.5, eh * 0.22);
      lashX.lineJoin = "round";
      traceRing(lashX, ring, face, width, height);
      lashX.stroke();
      lashX.restore();
    }

    // brows
    for (const ring of [LEFT_BROW, RIGHT_BROW]) {
      traceRing(browsX, ring, face, width, height);
      browsX.fill();
    }

    // cheeks: soft discs between eye-outer corner and mouth corner
    const faceW = Math.abs(face[L_EYE_OUTER].x - face[R_EYE_OUTER].x) * width;
    const radius = Math.max(6, faceW * 0.28);
    for (const [eye, mouth] of [
      [R_EYE_OUTER, R_MOUTH],
      [L_EYE_OUTER, L_MOUTH],
    ] as const) {
      const cx = ((face[eye].x + face[mouth].x) / 2) * width;
      const cy = ((face[eye].y + face[mouth].y) / 2) * height;
      cheeksX.beginPath();
      cheeksX.arc(cx, cy, radius, 0, Math.PI * 2);
      cheeksX.fill();
    }
  }

  // Feather: cheeks strongly (soft blush), iris barely, the rest lightly.
  const lipsF = feathered(lipsC, width, height, soft);
  const eyesF = feathered(eyesC, width, height, soft);
  const irisF = irisC; // keep crisp for sharpen/contrast
  const teethF = feathered(teethC, width, height, soft);
  const cheeksF = feathered(cheeksC, width, height, Math.round(soft * 6));
  const browsF = feathered(browsC, width, height, soft);
  const lidF = feathered(lidC, width, height, Math.round(soft * 3));
  const lashF = feathered(lashC, width, height, Math.max(1, Math.round(soft * 0.75)));

  return {
    partsA: pack(width, height, lipsF, eyesF, irisF),
    partsB: pack(width, height, cheeksF, browsF, teethF),
    partsC: pack(width, height, lidF, lashF, null),
  };
}
