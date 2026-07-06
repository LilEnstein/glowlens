import type { SliderKey } from "@/store/editorStore";

/** Normalized whole-image color-pass uniforms (each in [-1, 1], 0 = identity). */
export interface ColorParams {
  brightness: number;
  contrast: number;
  temperature: number;
  tint: number;
  saturation: number;
}

/**
 * Map raw slider values (color group: −100..100) to shader uniforms.
 * Kept in TS (not the shader) so the mapping is testable and the shader
 * stays a pure identity-at-zero function.
 */
export function toColorParams(sliders: Record<SliderKey, number>): ColorParams {
  return {
    brightness: sliders.brightness / 100,
    contrast: sliders.contrast / 100,
    temperature: sliders.temperature / 100,
    tint: sliders.tint / 100,
    saturation: sliders.saturation / 100,
  };
}
