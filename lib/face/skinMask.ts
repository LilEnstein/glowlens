import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import {
  LEFT_BROW,
  LEFT_EYE,
  OVAL,
  RIGHT_BROW,
  RIGHT_EYE,
  lipRings,
  traceRing,
} from "./landmarkRings";

/**
 * Build a grayscale skin mask (white = skin) from face landmarks.
 *
 * Strategy (plan §0.3, §3.2): fill the face-oval polygon white, then paint the
 * eyes / eyebrows / lips black to protect them, union across all faces, then
 * feather with a blur so the beauty effects fade in softly.
 *
 * B1 refinement: when a segmentation skin-coverage canvas is supplied (from
 * lib/face/segmenter.ts), the feathered polygon mask is multiplied by it so the
 * mask stops spilling onto hair / clothes / background and picks up the neck.
 * Without it, behaviour is exactly the original M3 polygon mask (fallback).
 *
 * Coordinates are normalized [0,1] (top-left) → drawn at the given (preview)
 * resolution; uploaded raw like the image so uv samples align.
 */
export function buildSkinMask(
  faces: NormalizedLandmark[][],
  width: number,
  height: number,
  segSkin?: HTMLCanvasElement | null
): HTMLCanvasElement {
  const sharp = document.createElement("canvas");
  sharp.width = width;
  sharp.height = height;
  const ctx = sharp.getContext("2d");
  if (!ctx) throw new Error("Không tạo được canvas cho skin mask.");

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);

  // Skin regions (white): the face oval.
  ctx.fillStyle = "#fff";
  for (const face of faces) {
    traceRing(ctx, OVAL, face, width, height);
    ctx.fill();
  }

  // Protect eyes / brows / lips (black).
  ctx.fillStyle = "#000";
  for (const face of faces) {
    for (const ring of [LEFT_EYE, RIGHT_EYE, LEFT_BROW, RIGHT_BROW]) {
      traceRing(ctx, ring, face, width, height);
      ctx.fill();
    }
    traceRing(ctx, lipRings(face).outer, face, width, height);
    ctx.fill();
  }

  // Feather the edges so effects fade softly.
  const feather = Math.max(3, Math.round(Math.max(width, height) * 0.01));
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const octx = out.getContext("2d");
  if (!octx) throw new Error("Không tạo được canvas feather cho skin mask.");
  octx.filter = `blur(${feather}px)`;
  octx.drawImage(sharp, 0, 0);

  // B1: intersect with the (blurred) segmentation skin coverage to cut spill.
  if (segSkin) {
    octx.filter = `blur(${Math.round(feather * 0.6)}px)`;
    octx.globalCompositeOperation = "multiply";
    octx.drawImage(segSkin, 0, 0, width, height);
    octx.globalCompositeOperation = "source-over";
    octx.filter = "none";
  }

  return out;
}
