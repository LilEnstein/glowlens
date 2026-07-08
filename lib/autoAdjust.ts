import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { analyzeFace } from "@/lib/analysis/skinStats";
import type { SliderKey } from "@/store/editorStore";

/**
 * Auto preset (B2, extends M3.5). Analyses the skin + lighting once and derives
 * sensible starting slider values — smoothing/whitening scaled to skin state,
 * redness/even-tone to blotchiness, shadow-lift/highlight-recovery to the
 * exposure of the face. The user keeps editing from here. Returns only the keys
 * it sets, so unrelated sliders (temperature, LUT, …) are left untouched.
 */
export function computeAutoPreset(
  preview: ImageBitmap,
  mask: HTMLCanvasElement | null,
  faces: NormalizedLandmark[][]
): Partial<Record<SliderKey, number>> {
  const { skin, lighting } = analyzeFace(preview, mask, faces);
  if (skin.count === 0) return {};

  const clamp = (v: number, a: number, z: number) =>
    Math.round(Math.max(a, Math.min(z, v)));

  // Darker skin → a little more whitening; brighter → less. Capped so it can't
  // look fake (spec §9).
  const darkness = Math.max(0, 0.55 - skin.meanLuma);

  return {
    smooth: clamp(28 + skin.variance * 34, 20, 62),
    // Prefer relighting (brighten) over repainting (whiten) for a dark face:
    // brighten evens the lighting and keeps texture/chroma, so it leads.
    brighten: clamp(darkness * 160 + lighting.shadowClip * 60, 0, 50),
    whiten: clamp(darkness * 90, 0, 32),
    evenTone: clamp(18 + skin.variance * 32 + skin.redness * 20, 12, 48),
    redness: clamp(skin.redness * 60, 0, 55),
    shadowLift: clamp(
      lighting.shadowClip * 140 + darkness * 60,
      0,
      50
    ),
    highlightRecovery: clamp(lighting.highlightClip * 160, 0, 45),
    brightness: clamp((0.48 - skin.meanLuma) * 45, -18, 18),
  };
}
