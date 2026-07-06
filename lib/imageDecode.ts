/** Longest edge (px) for the preview texture used during real-time editing. */
export const PREVIEW_MAX_EDGE = 1600;

/** Warn (and downscale the working full-res) above this many megapixels. */
export const MAX_MEGAPIXELS = 30;

export interface LoadedImage {
  /** Full-resolution bitmap kept in memory for export (M6). */
  fullBitmap: ImageBitmap;
  /** Downscaled bitmap (≤ PREVIEW_MAX_EDGE) used for the live preview. */
  previewBitmap: ImageBitmap;
  fullWidth: number;
  fullHeight: number;
  previewWidth: number;
  previewHeight: number;
  fileName: string;
  /** Non-fatal message to surface to the user (e.g. huge image downscaled). */
  warning?: string;
}

const ACCEPTED = /^image\/(jpeg|png|webp)$/;

/**
 * Decode a File/Blob into a full-res bitmap + a ≤1600px preview bitmap.
 * The heavy face detection / mask generation runs once on load elsewhere;
 * this only prepares the textures. Everything stays in the browser.
 */
export async function decodeImageFile(file: File): Promise<LoadedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("File không phải là ảnh.");
  }
  if (file.type && !ACCEPTED.test(file.type)) {
    // Still try to decode — browsers may support more — but note it.
    console.warn(`Định dạng ${file.type} có thể không được hỗ trợ đầy đủ.`);
  }

  let warning: string | undefined;
  let fullBitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });

  // Guard against absurdly large images (GPU texture limits, memory).
  const megapixels = (fullBitmap.width * fullBitmap.height) / 1_000_000;
  if (megapixels > MAX_MEGAPIXELS) {
    const scale = Math.sqrt(MAX_MEGAPIXELS / megapixels);
    const w = Math.round(fullBitmap.width * scale);
    const h = Math.round(fullBitmap.height * scale);
    const downscaled = await createImageBitmap(fullBitmap, {
      resizeWidth: w,
      resizeHeight: h,
      resizeQuality: "high",
    });
    fullBitmap.close();
    fullBitmap = downscaled;
    warning = `Ảnh rất lớn (${megapixels.toFixed(
      0
    )}MP) — đã giảm xuống ~${MAX_MEGAPIXELS}MP để xử lý mượt.`;
  }

  const fullWidth = fullBitmap.width;
  const fullHeight = fullBitmap.height;

  const longEdge = Math.max(fullWidth, fullHeight);
  let previewBitmap = fullBitmap;
  let previewWidth = fullWidth;
  let previewHeight = fullHeight;

  if (longEdge > PREVIEW_MAX_EDGE) {
    const scale = PREVIEW_MAX_EDGE / longEdge;
    previewWidth = Math.round(fullWidth * scale);
    previewHeight = Math.round(fullHeight * scale);
    previewBitmap = await createImageBitmap(fullBitmap, {
      resizeWidth: previewWidth,
      resizeHeight: previewHeight,
      resizeQuality: "high",
    });
  }

  return {
    fullBitmap,
    previewBitmap,
    fullWidth,
    fullHeight,
    previewWidth,
    previewHeight,
    fileName: file.name || "image",
    warning,
  };
}

/** Rotate a bitmap 90° clockwise (lossless — no resampling). */
export async function rotateBitmap90(bitmap: ImageBitmap): Promise<ImageBitmap> {
  const w = bitmap.width;
  const h = bitmap.height;
  const canvas = document.createElement("canvas");
  canvas.width = h; // dimensions swap on a 90° turn
  canvas.height = w;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không tạo được canvas để xoay ảnh.");
  ctx.translate(h / 2, w / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(bitmap, -w / 2, -h / 2);
  return createImageBitmap(canvas);
}
