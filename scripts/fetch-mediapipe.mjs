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
const modelDst = path.join(root, "public/models/face_landmarker.task");

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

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

if (await exists(modelDst)) {
  console.log("[fetch-mediapipe] model already present");
} else {
  console.log("[fetch-mediapipe] downloading face_landmarker.task …");
  const res = await fetch(MODEL_URL);
  if (!res.ok) {
    console.error(
      `[fetch-mediapipe] model download failed: ${res.status} ${res.statusText}`
    );
    process.exit(1);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(modelDst, buf);
  console.log(
    `[fetch-mediapipe] saved model (${(buf.length / 1e6).toFixed(1)} MB)`
  );
}

console.log("[fetch-mediapipe] done — public/models/ ready");
