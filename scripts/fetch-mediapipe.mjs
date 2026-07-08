// Populate public/models/ with self-hosted MediaPipe assets (no CDN, spec §7.1):
//   - the 4 wasm files FaceLandmarker actually loads, copied from node_modules
//   - face_landmarker.task (float16), downloaded from Google's model storage
// Idempotent: skips anything already present. Runs on predev/prebuild.
import { access, copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wasmSrc = path.join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmDst = path.join(root, "public/models/wasm");

// landmarker: 478-pt mesh · detector: BlazeFace bboxes for the small-face sweep
const MODELS = [
  {
    url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    dst: path.join(root, "public/models/face_landmarker.task"),
  },
  {
    url: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
    dst: path.join(root, "public/models/blaze_face_short_range.tflite"),
  },
  {
    // Face parsing (B1): bg / hair / body-skin / face-skin / clothes / others.
    // ~16MB, lazy-loaded only when a beauty feature that needs it is used.
    url: "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite",
    dst: path.join(root, "public/models/selfie_multiclass_256x256.tflite"),
  },
];

// FilesetResolver.forVisionTasks loads SIMD, falling back to nosimd.
const WASM_FILES = [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_nosimd_internal.js",
  "vision_wasm_nosimd_internal.wasm",
];

const exists = (p) =>
  access(p).then(
    () => true,
    () => false
  );

await mkdir(wasmDst, { recursive: true });

if (!(await exists(wasmSrc))) {
  console.error(
    "[fetch-mediapipe] node_modules/@mediapipe/tasks-vision/wasm missing — run `npm install` first."
  );
  process.exit(1);
}

for (const file of WASM_FILES) {
  const dst = path.join(wasmDst, file);
  if (await exists(dst)) continue;
  await copyFile(path.join(wasmSrc, file), dst);
  console.log(`[fetch-mediapipe] copied ${file}`);
}

for (const { url, dst } of MODELS) {
  const name = path.basename(dst);
  if (await exists(dst)) {
    console.log(`[fetch-mediapipe] ${name} already present`);
    continue;
  }
  console.log(`[fetch-mediapipe] downloading ${name} …`);
  const res = await fetch(url);
  if (!res.ok) {
    console.error(
      `[fetch-mediapipe] ${name} download failed: ${res.status} ${res.statusText}`
    );
    process.exit(1);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(dst, buf);
  console.log(
    `[fetch-mediapipe] saved ${name} (${(buf.length / 1e6).toFixed(1)} MB)`
  );
}

console.log("[fetch-mediapipe] done — public/models/ ready");
