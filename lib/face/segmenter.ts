import { ImageSegmenter, FilesetResolver } from "@mediapipe/tasks-vision";

/**
 * Face parsing via MediaPipe ImageSegmenter (B1, plan §5c/R2). The
 * selfie_multiclass model labels every pixel bg / hair / body-skin / face-skin /
 * clothes / others. We turn that into two grayscale coverage canvases — skin
 * (face + body) and hair — used to (a) trim the landmark skin mask so beauty
 * effects don't spill onto hair/clothes/background and include the neck, and
 * (b) drive hair enhancement (B3).
 *
 * Lazy: the ~16MB model only loads the first time a feature needs parsing, not
 * on page load. Runs once per image (never per slider drag).
 */

// selfie_multiclass_256x256 category indices.
const CAT_HAIR = 1;
const CAT_BODY_SKIN = 2;
const CAT_FACE_SKIN = 3;

const MODEL = "/models/selfie_multiclass_256x256.tflite";
const WASM_PATH = "/models/wasm";

let filesetPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null =
  null;
function loadFileset() {
  if (!filesetPromise) filesetPromise = FilesetResolver.forVisionTasks(WASM_PATH);
  return filesetPromise;
}

let segmenterPromise: Promise<ImageSegmenter> | null = null;
let ready = false;

export function loadSegmenter(): Promise<ImageSegmenter> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const fileset = await loadFileset();
      const seg = await ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL },
        runningMode: "IMAGE",
        outputCategoryMask: true,
        outputConfidenceMasks: false,
      });
      ready = true;
      return seg;
    })().catch((err) => {
      segmenterPromise = null; // allow retry
      throw err;
    });
  }
  return segmenterPromise;
}

export function isSegmenterReady(): boolean {
  return ready;
}

export interface ParseResult {
  /** White where skin (face + body/neck), at the requested resolution. */
  skin: HTMLCanvasElement;
  /** White where hair. */
  hair: HTMLCanvasElement;
}

function maskCanvas(
  cat: Uint8Array,
  mw: number,
  mh: number,
  keep: (c: number) => boolean,
  outW: number,
  outH: number
): HTMLCanvasElement {
  // Paint the category mask 1:1, then scale to the output (preview) size.
  const small = document.createElement("canvas");
  small.width = mw;
  small.height = mh;
  const sctx = small.getContext("2d");
  if (!sctx) throw new Error("Không tạo được canvas cho segmentation.");
  const img = sctx.createImageData(mw, mh);
  for (let i = 0; i < cat.length; i++) {
    const on = keep(cat[i]) ? 255 : 0;
    img.data[i * 4] = on;
    img.data[i * 4 + 1] = on;
    img.data[i * 4 + 2] = on;
    img.data[i * 4 + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);

  const out = document.createElement("canvas");
  out.width = outW;
  out.height = outH;
  const octx = out.getContext("2d");
  if (!octx) throw new Error("Không tạo được canvas scale cho segmentation.");
  octx.imageSmoothingEnabled = true;
  octx.drawImage(small, 0, 0, outW, outH);
  return out;
}

/**
 * Run parsing on `bitmap` and return skin + hair coverage at (outW,outH)
 * (the preview resolution, so the masks line up with the editing textures).
 */
export async function parseFace(
  bitmap: ImageBitmap,
  outW: number,
  outH: number
): Promise<ParseResult> {
  const seg = await loadSegmenter();
  const result = seg.segment(bitmap);
  const cm = result.categoryMask;
  if (!cm) throw new Error("Segmentation không trả về category mask.");
  const mw = cm.width;
  const mh = cm.height;
  const cat = cm.getAsUint8Array();
  const skin = maskCanvas(
    cat,
    mw,
    mh,
    (c) => c === CAT_FACE_SKIN || c === CAT_BODY_SKIN,
    outW,
    outH
  );
  const hair = maskCanvas(cat, mw, mh, (c) => c === CAT_HAIR, outW, outH);
  cm.close();
  return { skin, hair };
}
