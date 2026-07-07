import {
  FaceDetector,
  FaceLandmarker,
  FilesetResolver,
  type Detection,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";

// Self-hosted assets (see scripts/fetch-mediapipe.mjs), loaded same-origin.
const WASM_PATH = "/models/wasm";
const LANDMARKER_MODEL = "/models/face_landmarker.task";
const DETECTOR_MODEL = "/models/blaze_face_short_range.tflite";

/** Max faces used by the app (union skin mask over all of them). */
const MAX_FACES = 5;
/** Tile size / stride for the small-face sweep (px at preview resolution). */
const TILE = 640;
const TILE_STEP = 480;

let logsDemoted = false;

/**
 * MediaPipe's WASM prints benign glog lines ("INFO: Created TensorFlow Lite
 * XNNPACK delegate…") through console.error/warn, which Next 16's dev overlay
 * then surfaces as a "Console Error". Demote only those info/warning lines to
 * console.debug; genuine errors are left alone. Installed before the wasm
 * module instantiates so it captures the patched console.
 */
function demoteMediaPipeLogs(): void {
  if (logsDemoted || typeof window === "undefined") return;
  logsDemoted = true;
  const isInfoLine = (args: unknown[]) =>
    typeof args[0] === "string" &&
    // "INFO: …", "WARNING: …", or glog compact "I0706 …" / "W0706 …"
    /^(INFO|WARNING)\b|^[IW]\d{4}\s/.test(args[0]);
  (["error", "warn"] as const).forEach((method) => {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      if (isInfoLine(args)) console.debug(...args);
      else original(...args);
    };
  });
}

let filesetPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null =
  null;

function loadFileset() {
  if (!filesetPromise) {
    demoteMediaPipeLogs();
    filesetPromise = FilesetResolver.forVisionTasks(WASM_PATH);
  }
  return filesetPromise;
}

let landmarkerPromise: Promise<FaceLandmarker> | null = null;
let ready = false;

/**
 * Lazily create the FaceLandmarker (once). The ~15MB wasm + ~4MB model are
 * only fetched the first time this is called — i.e. when the user drops their
 * first image — not on page load.
 */
export function loadFaceLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const fileset = await loadFileset();
      const landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: LANDMARKER_MODEL },
        runningMode: "IMAGE",
        numFaces: MAX_FACES,
        minFaceDetectionConfidence: 0.3,
        minFacePresenceConfidence: 0.3,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });
      ready = true;
      return landmarker;
    })().catch((err) => {
      // Allow a later retry if the first load failed (offline, etc.).
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

let detectorPromise: Promise<FaceDetector> | null = null;

/** Lazy BlazeFace bbox detector (~0.2MB) for the small-face sweep. */
function loadFaceDetector(): Promise<FaceDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const fileset = await loadFileset();
      return FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: DETECTOR_MODEL },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.4,
      });
    })().catch((err) => {
      detectorPromise = null;
      throw err;
    });
  }
  return detectorPromise;
}

/** True once the model is loaded — used to show the right progress message. */
export function isFaceLandmarkerReady(): boolean {
  return ready;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
}

function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/** Keep the highest-score box among overlapping duplicates. */
function nms(boxes: Box[], threshold: number): Box[] {
  const sorted = [...boxes].sort((a, b) => b.score - a.score);
  const kept: Box[] = [];
  for (const b of sorted) {
    if (kept.every((k) => iou(k, b) < threshold)) kept.push(b);
  }
  return kept;
}

/** Window origins covering [0, total] with tile-sized windows. */
function gridPositions(total: number, tile: number, step: number): number[] {
  if (total <= tile) return [0];
  const out: number[] = [];
  for (let p = 0; p + tile < total; p += step) out.push(p);
  const last = total - tile;
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

function imageToCanvas(image: ImageBitmap): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Không tạo được canvas cho nhận diện khuôn mặt.");
  ctx.drawImage(image, 0, 0);
  return canvas;
}

function centroid(face: NormalizedLandmark[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const p of face) {
    x += p.x;
    y += p.y;
  }
  return { x: x / face.length, y: y / face.length };
}

/**
 * Stage-1 of the two-stage pipeline: BlazeFace bbox sweep over the whole
 * frame plus overlapping tiles. Tiling makes a small face large *relative to
 * its window*, which is what the short-range detector needs. Duplicates from
 * overlapping windows are merged with NMS.
 */
function sweepDetections(
  detector: FaceDetector,
  full: HTMLCanvasElement
): Box[] {
  const W = full.width;
  const H = full.height;
  const boxes: Box[] = [];
  const add = (dets: Detection[], offX: number, offY: number) => {
    for (const d of dets) {
      const bb = d.boundingBox;
      if (!bb || bb.width < 20 || bb.height < 20) continue; // junk
      boxes.push({
        x: bb.originX + offX,
        y: bb.originY + offY,
        w: bb.width,
        h: bb.height,
        score: d.categories[0]?.score ?? 0,
      });
    }
  };

  add(detector.detect(full).detections, 0, 0);

  if (W > TILE || H > TILE) {
    const tile = document.createElement("canvas");
    const tctx = tile.getContext("2d");
    if (tctx) {
      for (const y of gridPositions(H, TILE, TILE_STEP)) {
        for (const x of gridPositions(W, TILE, TILE_STEP)) {
          const tw = Math.min(TILE, W - x);
          const th = Math.min(TILE, H - y);
          tile.width = tw;
          tile.height = th;
          tctx.drawImage(full, x, y, tw, th, 0, 0, tw, th);
          add(detector.detect(tile).detections, x, y);
        }
      }
    }
  }

  return nms(boxes, 0.4).slice(0, 10);
}

/**
 * Stage-2: run the landmarker on an enlarged square crop around a detected
 * bbox (small crops are upscaled so the mesh model gets enough pixels), then
 * map the normalized landmarks back to full-image coordinates.
 */
function landmarkCrop(
  landmarker: FaceLandmarker,
  full: HTMLCanvasElement,
  box: Box
): NormalizedLandmark[] | null {
  const W = full.width;
  const H = full.height;
  const side = Math.max(box.w, box.h) * 2.2;
  const cw = Math.min(Math.max(side, 160), W);
  const ch = Math.min(Math.max(side, 160), H);
  const sx = Math.min(Math.max(box.x + box.w / 2 - cw / 2, 0), W - cw);
  const sy = Math.min(Math.max(box.y + box.h / 2 - ch / 2, 0), H - ch);

  const scale = Math.max(1, 256 / Math.min(cw, ch));
  const crop = document.createElement("canvas");
  crop.width = Math.round(cw * scale);
  crop.height = Math.round(ch * scale);
  const cctx = crop.getContext("2d");
  if (!cctx) return null;
  cctx.drawImage(full, sx, sy, cw, ch, 0, 0, crop.width, crop.height);

  // The crop may catch a neighbouring face too — keep the one nearest center.
  let best: NormalizedLandmark[] | null = null;
  let bestDist = Infinity;
  for (const f of landmarker.detect(crop).faceLandmarks) {
    const c = centroid(f);
    const d = Math.hypot(c.x - 0.5, c.y - 0.5);
    if (d < bestDist) {
      bestDist = d;
      best = f;
    }
  }
  if (!best) return null;

  return best.map((p) => ({
    x: (sx + p.x * cw) / W,
    y: (sy + p.y * ch) / H,
    z: (p.z * cw) / W,
    visibility: p.visibility,
  }));
}

/**
 * Detect faces — two-stage (roadmap steps 1–3, adapted for the browser):
 *
 *   1. FaceLandmarker on the whole frame — catches large/selfie faces.
 *   2. BlazeFace bbox sweep (whole frame + overlapping tiles) → for each new
 *      bbox, landmark an enlarged crop and map coordinates back. This is what
 *      finds the small faces in wide group shots that stage 1 misses.
 *
 * Runs once per loaded image (never per slider drag). Results are normalized
 * [0,1], origin top-left, deduplicated by landmark centroid.
 */
export async function detectFaces(
  image: ImageBitmap
): Promise<{ faceLandmarks: NormalizedLandmark[][] }> {
  const [landmarker, detector] = await Promise.all([
    loadFaceLandmarker(),
    loadFaceDetector(),
  ]);

  const full = imageToCanvas(image);

  const faces: NormalizedLandmark[][] = [];
  const addFace = (face: NormalizedLandmark[]) => {
    const c = centroid(face);
    const dup = faces.some((f) => {
      const e = centroid(f);
      return Math.hypot(e.x - c.x, e.y - c.y) < 0.05;
    });
    if (!dup) faces.push(face);
  };

  // Stage 1 — whole frame.
  for (const f of landmarker.detect(full).faceLandmarks) addFace(f);
  const stage1Count = faces.length;

  // Stage 2 — bbox sweep + crop landmarks for what stage 1 missed.
  if (faces.length < MAX_FACES) {
    for (const box of sweepDetections(detector, full)) {
      if (faces.length >= MAX_FACES) break;
      const mapped = landmarkCrop(landmarker, full, box);
      if (mapped) addFace(mapped);
    }
  }

  const found = faces.slice(0, MAX_FACES);
  // console.info is visible at the default DevTools level (unlike console.debug).
  console.info(
    `%c[GlowLens]%c nhận diện: ${found.length} khuôn mặt (toàn khung ${stage1Count}, quét ô ${found.length - stage1Count}) trên ảnh ${image.width}×${image.height}px`,
    "color:#38bdf8;font-weight:bold",
    "color:inherit"
  );
  return { faceLandmarks: found };
}

/**
 * Manual marking: landmark a face at a user-clicked point (normalized, top-left)
 * when auto-detect missed it. Crops a window around the click, upscales, runs
 * the landmarker, and maps the nearest-to-center face back to image space.
 * Returns null if no face is found there.
 */
export async function detectFaceAt(
  image: ImageBitmap,
  nx: number,
  ny: number
): Promise<NormalizedLandmark[] | null> {
  const landmarker = await loadFaceLandmarker();
  const full = imageToCanvas(image);
  const s = Math.min(full.width, full.height) * 0.22;
  const box: Box = {
    x: nx * full.width - s / 2,
    y: ny * full.height - s / 2,
    w: s,
    h: s,
    score: 1,
  };
  return landmarkCrop(landmarker, full, box);
}
