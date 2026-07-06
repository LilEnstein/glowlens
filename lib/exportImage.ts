import type { LoadedImage } from "@/lib/imageDecode";

export type ExportFormat = "jpeg" | "png";

/**
 * M0: export the full-resolution image straight to a downloaded file.
 * There are no adjustments yet, so a 2D-canvas passthrough is enough and
 * keeps the I/O path complete. M6 replaces the draw with a full-res run of
 * the WebGL pipeline so the export matches the on-screen preview exactly.
 */
export async function exportImage(
  img: LoadedImage,
  format: ExportFormat = "jpeg",
  quality = 0.92
): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = img.fullWidth;
  canvas.height = img.fullHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không tạo được canvas để export.");
  ctx.drawImage(img.fullBitmap, 0, 0);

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

function exportFileName(original: string, format: ExportFormat): string {
  const base = original.replace(/\.[^.]+$/, "") || "glowlens";
  const ext = format === "png" ? "png" : "jpg";
  return `${base}-glowlens.${ext}`;
}
