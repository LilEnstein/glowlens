import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

export interface FaceBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Padded bounding box (normalized, top-left origin) around a face's landmarks —
 * used to draw the focus frame and to hit-test clicks. Padding gives the frame
 * some breathing room and makes small faces easier to click.
 */
export function faceBounds(
  face: NormalizedLandmark[],
  pad = 0.06
): FaceBounds {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of face) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const px = w * pad;
  const py = h * pad;
  const x = Math.max(0, minX - px);
  const y = Math.max(0, minY - py);
  return {
    x,
    y,
    w: Math.min(1, maxX + px) - x,
    h: Math.min(1, maxY + py) - y,
  };
}

export function pointInBounds(
  b: FaceBounds,
  nx: number,
  ny: number
): boolean {
  return nx >= b.x && nx <= b.x + b.w && ny >= b.y && ny <= b.y + b.h;
}
