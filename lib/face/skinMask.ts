import { FaceLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";

/**
 * Build a grayscale skin mask (white = skin) from face landmarks.
 *
 * Strategy (plan §0.3, §3.2): fill the face-oval polygon white, then paint the
 * eyes / eyebrows / lips black to protect them, union across all faces, then
 * feather the whole thing with a blur so the beauty effects fade in softly.
 * Coordinates are normalized [0,1] (origin top-left) → drawn at the given
 * (preview) resolution; the texture is uploaded flip-Y like the image so uv
 * samples align.
 */

type Connection = { start: number; end: number };

/** Trace an ordered vertex ring from a MediaPipe connection set (a closed loop). */
function ringFromConnections(conns: readonly Connection[]): number[] {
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

const OVAL = ringFromConnections(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL);
const HOLES = [
  FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
  FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
  FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
  FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
  FaceLandmarker.FACE_LANDMARKS_LIPS,
].map(ringFromConnections);

function traceRing(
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

export function buildSkinMask(
  faces: NormalizedLandmark[][],
  width: number,
  height: number
): HTMLCanvasElement {
  const sharp = document.createElement("canvas");
  sharp.width = width;
  sharp.height = height;
  const ctx = sharp.getContext("2d");
  if (!ctx) throw new Error("Không tạo được canvas cho skin mask.");

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);

  // Skin regions (white).
  ctx.fillStyle = "#fff";
  for (const face of faces) {
    traceRing(ctx, OVAL, face, width, height);
    ctx.fill();
  }

  // Protect eyes / brows / lips (black).
  ctx.fillStyle = "#000";
  for (const face of faces) {
    for (const hole of HOLES) {
      traceRing(ctx, hole, face, width, height);
      ctx.fill();
    }
  }

  // Feather the edges so effects tan mượt (fade softly).
  const feather = Math.max(3, Math.round(Math.max(width, height) * 0.01));
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const octx = out.getContext("2d");
  if (!octx) throw new Error("Không tạo được canvas feather cho skin mask.");
  octx.filter = `blur(${feather}px)`;
  octx.drawImage(sharp, 0, 0);
  return out;
}
