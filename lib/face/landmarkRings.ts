import { FaceLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";

/**
 * Shared helpers to turn MediaPipe FaceLandmarker connection sets into ordered
 * vertex rings, and to rasterise them onto a 2D canvas. Used by the skin mask
 * (M3) and the part masks (B1). Coordinates are normalized [0,1], top-left.
 */

export type Connection = { start: number; end: number };

/** Trace the single closed loop starting at conns[0] (oval / eye / brow / iris). */
export function ringFromConnections(conns: readonly Connection[]): number[] {
  const next = new Map<number, number>();
  for (const c of conns) next.set(c.start, c.end);
  const start = conns[0].start;
  const ring = [start];
  let cur = start;
  for (let i = 0; i < conns.length; i++) {
    const n = next.get(cur);
    if (n === undefined || n === start) break;
    ring.push(n);
    cur = n;
  }
  return ring;
}

/** Return every disjoint closed loop in a connection set (lips = outer + inner). */
export function ringsFromConnections(conns: readonly Connection[]): number[][] {
  const next = new Map<number, number>();
  for (const c of conns) next.set(c.start, c.end);
  const seen = new Set<number>();
  const rings: number[][] = [];
  for (const c of conns) {
    if (seen.has(c.start)) continue;
    const ring: number[] = [];
    let cur: number | undefined = c.start;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      ring.push(cur);
      cur = next.get(cur);
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

export const OVAL = ringFromConnections(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL);
export const LEFT_EYE = ringFromConnections(FaceLandmarker.FACE_LANDMARKS_LEFT_EYE);
export const RIGHT_EYE = ringFromConnections(FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE);
export const LEFT_BROW = ringFromConnections(FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW);
export const RIGHT_BROW = ringFromConnections(FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW);
export const LEFT_IRIS = ringFromConnections(FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS);
export const RIGHT_IRIS = ringFromConnections(FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS);

// Lips gives two loops; classify per-face by area (outer is larger).
export const LIP_RINGS = ringsFromConnections(FaceLandmarker.FACE_LANDMARKS_LIPS);

export function polygonArea(
  ring: readonly number[],
  face: NormalizedLandmark[]
): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = face[ring[i]];
    const q = face[ring[(i + 1) % ring.length]];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

/** Outer + inner lip rings for a specific face (outer = larger area). */
export function lipRings(face: NormalizedLandmark[]): {
  outer: number[];
  inner: number[] | null;
} {
  if (LIP_RINGS.length < 2) return { outer: LIP_RINGS[0] ?? [], inner: null };
  const sorted = [...LIP_RINGS].sort(
    (r1, r2) => polygonArea(r2, face) - polygonArea(r1, face)
  );
  return { outer: sorted[0], inner: sorted[1] };
}

export function traceRing(
  ctx: CanvasRenderingContext2D,
  ring: readonly number[],
  face: NormalizedLandmark[],
  w: number,
  h: number
): void {
  ctx.beginPath();
  for (let i = 0; i < ring.length; i++) {
    const p = face[ring[i]];
    const x = p.x * w;
    const y = p.y * h;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Centroid of a ring in pixel space. */
export function ringCentroid(
  ring: readonly number[],
  face: NormalizedLandmark[],
  w: number,
  h: number
): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const idx of ring) {
    x += face[idx].x * w;
    y += face[idx].y * h;
  }
  return { x: x / ring.length, y: y / ring.length };
}
