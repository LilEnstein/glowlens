/**
 * Cinematic LUT catalog (M4). Source of truth for the UI; kept in sync with
 * scripts/generate-luts.mjs (which bakes the matching PNGs + public/luts/luts.json).
 * A LUT is a 64³ cube in a 512×512 tiled PNG — see lib/gl/shaders/lut.ts.
 */
export interface LutPreset {
  id: string;
  name: string;
  file: string; // under /luts/
}

export const LUTS: LutPreset[] = [
  { id: "teal-orange", name: "Teal & Orange", file: "teal-orange.png" },
  { id: "film-warm", name: "Film Warm", file: "film-warm.png" },
  { id: "moody-dark", name: "Moody Dark", file: "moody-dark.png" },
  { id: "clean-bright", name: "Clean Bright", file: "clean-bright.png" },
  { id: "vintage-fade", name: "Vintage Fade", file: "vintage-fade.png" },
  { id: "bw-soft", name: "B&W Soft", file: "bw-soft.png" },
];

export function lutById(id: string | null): LutPreset | null {
  if (!id) return null;
  return LUTS.find((l) => l.id === id) ?? null;
}

// Loaded LUT bitmaps are cached — a LUT PNG never changes within a session.
const cache = new Map<string, ImageBitmap>();

/** Fetch + decode a LUT PNG (cached). Returns null if the id is unknown. */
export async function loadLutBitmap(id: string): Promise<ImageBitmap | null> {
  const preset = lutById(id);
  if (!preset) return null;
  const hit = cache.get(id);
  if (hit) return hit;
  const res = await fetch(`/luts/${preset.file}`);
  if (!res.ok) throw new Error(`Không tải được LUT ${preset.file}`);
  const bitmap = await createImageBitmap(await res.blob());
  cache.set(id, bitmap);
  return bitmap;
}
