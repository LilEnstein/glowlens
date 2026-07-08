import type { LoadedImage } from "@/lib/imageDecode";
import { rendererHandle } from "@/lib/gl/rendererHandle";

export type ExportFormat = "jpeg" | "png";

/**
 * M6: export the edited image at full resolution.
 *
 * Runs the whole WebGL pipeline (per-person passes → global colour → cinematic
 * present) once on the full-res bitmap via the live renderer, so the download
 * matches the on-screen preview exactly. Falls back to a plain full-res
 * passthrough of the original bitmap only if the renderer is unavailable or a
 * GPU export could not be produced — the I/O path never hard-fails.
 */
export async function exportImage(
  img: LoadedImage,
  format: ExportFormat = "jpeg",
  quality = 0.92
): Promise<void> {
  const renderer = rendererHandle.current;
  const rendered =
    renderer?.exportFullRes(img.fullBitmap, img.fullWidth, img.fullHeight) ??
    null;

  const canvas = rendered ?? drawPassthrough(img);

  const mime = format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, quality)
  );
  if (!blob) throw new Error("Xuất ảnh thất bại.");

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = exportFileName(img.fileName, format);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Fallback when no renderer is available: the original image, unedited. */
function drawPassthrough(img: LoadedImage): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = img.fullWidth;
  canvas.height = img.fullHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không tạo được canvas để export.");
  ctx.drawImage(img.fullBitmap, 0, 0);
  return canvas;
}

function exportFileName(original: string, format: ExportFormat): string {
  const base = original.replace(/\.[^.]+$/, "") || "glowlens";
  const ext = format === "png" ? "png" : "jpg";
  return `${base}-glowlens.${ext}`;
}
