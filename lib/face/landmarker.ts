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

/**
 * Lazily create the FaceLandmarker (once). The ~15MB wasm + ~4MB model are
 * only fetched the first time this is called — i.e. when the user drops their
 * first image — not on page load.
 */
export function loadFaceLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      demoteMediaPipeLogs();
      const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
      const landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_PATH },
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

/** True once the model is loaded — used to show the right progress message. */
export function isFaceLandmarkerReady(): boolean {
  return ready;
}

/**
 * Detect faces in an image. Runs once per loaded image (never per slider drag).
 * `result.faceLandmarks` is `NormalizedLandmark[][]` — one array of 478 points
 * per face, coordinates normalized [0,1] with origin top-left.
 *
 * The ImageBitmap is drawn onto a 2D canvas first: MediaPipe is inconsistent
 * with ImageBitmap inputs across browsers (can silently yield 0 faces), whereas
 * a canvas is the reliable path.
 */
export async function detectFaces(
  image: ImageBitmap
): Promise<FaceLandmarkerResult> {
  const landmarker = await loadFaceLandmarker();

  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Không tạo được canvas cho nhận diện khuôn mặt.");
  ctx.drawImage(image, 0, 0);

  const result = landmarker.detect(canvas);
  // console.info is visible at the default DevTools level (unlike console.debug).
  console.info(
    `%c[GlowLens]%c nhận diện: ${result.faceLandmarks.length} khuôn mặt trên ảnh ${image.width}×${image.height}px`,
    "color:#38bdf8;font-weight:bold",
    "color:inherit"
  );
  return result;
}
