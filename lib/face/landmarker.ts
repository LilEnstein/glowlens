import {
  FaceLandmarker,
  FilesetResolver,
  type FaceLandmarkerResult,
} from "@mediapipe/tasks-vision";

// Self-hosted assets (see scripts/fetch-mediapipe.mjs), loaded same-origin.
const WASM_PATH = "/models/wasm";
const MODEL_PATH = "/models/face_landmarker.task";
const MAX_FACES = 5;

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
      const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
      const landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_PATH },
        runningMode: "IMAGE",
        numFaces: MAX_FACES,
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

/** True once the model is loaded — used to show the right progress message. */
export function isFaceLandmarkerReady(): boolean {
  return ready;
}

/**
 * Detect faces in an image. Runs once per loaded image (never per slider drag).
 * `result.faceLandmarks` is `NormalizedLandmark[][]` — one array of 478 points
 * per face, coordinates normalized [0,1] with origin top-left.
 */
export async function detectFaces(
  image: ImageBitmap
): Promise<FaceLandmarkerResult> {
  const landmarker = await loadFaceLandmarker();
  return landmarker.detect(image);
}
