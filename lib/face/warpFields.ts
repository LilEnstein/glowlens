import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { WarpParams } from "@/lib/adjustments";
import { MAX_WARP_FIELDS } from "@/lib/gl/shaders/warp";
import { LEFT_IRIS, RIGHT_IRIS, ringCentroid } from "./landmarkRings";

/**
 * Geometry-warp fields (G1). Turns landmarks + slider params into the packed
 * uniform arrays the warp shader consumes (see shaders/warp.ts for layout).
 * All geometry is computed in aspect-corrected space (x·aspect, y) so radii
 * and displacements are circular/isotropic in image space; centres are stored
 * back in raw uv. Strengths scale with the face's own dimensions, so the same
 * slider value deforms a small face and a large face proportionally.
 */
export interface WarpFieldPack {
  count: number;
  a: Float32Array; // cx, cy, radius, strength
  b: Float32Array; // dirX, dirY, type, 0
}

const RADIAL = 0;
const SHIFT = 1;

// Canonical FaceMesh indices (478-pt model).
const FOREHEAD = 10;
const CHIN = 152;
const NOSE_TIP = 1;
const NOSE_BRIDGE = 168;
const ALA_L = 129; // nose wing outer, subject-left
const ALA_R = 358;
const EYE_L_OUT = 33;
const EYE_L_IN = 133;
const EYE_R_IN = 362;
const EYE_R_OUT = 263;
const EAR_L = 234; // face oval at ear level
const EAR_R = 454;
// Jaw pairs for face slimming: gonial angle → mid jaw → lower jaw, with a
// per-pair strength scale so the push tapers toward the chin.
const JAW_PAIRS: ReadonlyArray<readonly [number, number, number]> = [
  [58, 288, 1.0],
  [172, 397, 0.9],
  [136, 365, 0.7],
];
const CHIN_SIDE_L = 149;
const CHIN_SIDE_R = 378;

type Vec = { x: number; y: number };

const sub = (p: Vec, q: Vec): Vec => ({ x: p.x - q.x, y: p.y - q.y });
const dist = (p: Vec, q: Vec): number => Math.hypot(p.x - q.x, p.y - q.y);
const norm = (v: Vec): Vec => {
  const l = Math.hypot(v.x, v.y);
  return l < 1e-6 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l };
};

export function buildWarpFields(
  faces: NormalizedLandmark[][],
  params: WarpParams,
  aspect: number
): WarpFieldPack | null {
  const active =
    params.eye > 0 ||
    params.noseSlim > 0 ||
    params.noseLift > 0 ||
    params.faceSlim > 0 ||
    params.chin > 0;
  if (!active || faces.length === 0) return null;

  const a: number[] = [];
  const b: number[] = [];
  const push = (
    c: Vec, // centre, raw uv
    radius: number,
    strength: number,
    type: number,
    dir: Vec = { x: 0, y: 0 }
  ) => {
    if (a.length / 4 >= MAX_WARP_FIELDS) return;
    a.push(c.x, c.y, radius, strength);
    b.push(dir.x, dir.y, type, 0);
  };

  for (const face of faces) {
    // P = aspect-corrected point; raw = uv as stored/sampled.
    const P = (i: number): Vec => ({ x: face[i].x * aspect, y: face[i].y });
    const raw = (i: number): Vec => ({ x: face[i].x, y: face[i].y });

    const forehead = P(FOREHEAD);
    const chin = P(CHIN);
    const axisDown = norm(sub(chin, forehead)); // face axis, forehead → chin
    const faceW = dist(P(EAR_L), P(EAR_R));
    const faceH = dist(forehead, chin);
    if (faceW < 1e-4 || faceH < 1e-4) continue;

    // Perpendicular push from a jaw/chin point toward the face axis.
    const inwardAt = (p: Vec): Vec => {
      const w = sub(p, forehead);
      const along = w.x * axisDown.x + w.y * axisDown.y;
      const perp = { x: w.x - axisDown.x * along, y: w.y - axisDown.y * along };
      const n = norm(perp);
      return { x: -n.x, y: -n.y };
    };

    if (params.eye > 0) {
      const eyes = [
        { ring: LEFT_IRIS, w: dist(P(EYE_L_OUT), P(EYE_L_IN)) },
        { ring: RIGHT_IRIS, w: dist(P(EYE_R_IN), P(EYE_R_OUT)) },
      ];
      for (const e of eyes) {
        // centre of the iris ring in raw uv (w=1, h=1 keeps coords normalized)
        const c = ringCentroid(e.ring, face, 1, 1);
        // max ≈ 1.28× magnification at the centre, feathered to the edge
        push(c, e.w * 0.95, params.eye * 0.22, RADIAL);
      }
    }

    if (params.noseSlim > 0) {
      const noseW = dist(P(ALA_L), P(ALA_R));
      const toR = norm(sub(P(ALA_R), P(ALA_L)));
      const s = params.noseSlim * 0.09 * noseW;
      push(raw(ALA_L), noseW * 0.75, s, SHIFT, toR);
      push(raw(ALA_R), noseW * 0.75, s, SHIFT, { x: -toR.x, y: -toR.y });
    }

    if (params.noseLift > 0) {
      const noseLen = dist(P(NOSE_BRIDGE), P(NOSE_TIP));
      const up = { x: -axisDown.x, y: -axisDown.y };
      push(raw(NOSE_TIP), noseLen * 0.7, params.noseLift * 0.1 * noseLen, SHIFT, up);
    }

    if (params.faceSlim > 0) {
      for (const [li, ri, k] of JAW_PAIRS) {
        for (const i of [li, ri]) {
          const s = params.faceSlim * 0.035 * faceW * k;
          push(raw(i), faceW * 0.3, s, SHIFT, inwardAt(P(i)));
        }
      }
    }

    if (params.chin > 0) {
      for (const i of [CHIN_SIDE_L, CHIN_SIDE_R]) {
        const s = params.chin * 0.03 * faceW;
        push(raw(i), faceW * 0.18, s, SHIFT, inwardAt(P(i)));
      }
      // slight chin extension along the axis sells the "V" shape
      push(raw(CHIN), faceW * 0.16, params.chin * 0.02 * faceH, SHIFT, axisDown);
    }
  }

  const count = a.length / 4;
  if (count === 0) return null;
  return { count, a: new Float32Array(a), b: new Float32Array(b) };
}
