import type { SliderKey } from "@/store/editorStore";

/** Normalized whole-image color-pass uniforms (0 = identity). */
export interface ColorParams {
  brightness: number; // [-1, 1]
  contrast: number; // [-1, 1]
  temperature: number; // [-1, 1]
  tint: number; // [-1, 1]
  saturation: number; // [-1, 1]
  shadowLift: number; // [0, 1] raise shadows (B2)
  highlight: number; // [0, 1] recover highlights (B2)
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
    shadowLift: sliders.shadowLift / 100,
    highlight: sliders.highlightRecovery / 100,
  };
}

/** Skin beauty uniforms (each in [0,1], 0 = identity). Applied via the mask. */
export interface SkinParams {
  smooth: number;
  whiten: number;
  even: number;
  redness: number; // redness reduction (B2)
  brighten: number; // natural relight, frequency-aware (§5e)
}

export function toSkinParams(sliders: Record<SliderKey, number>): SkinParams {
  return {
    smooth: sliders.smooth / 100,
    whiten: sliders.whiten / 100,
    even: sliders.evenTone / 100,
    redness: sliders.redness / 100,
    brighten: sliders.brighten / 100,
  };
}

/** Detail-enhancement uniforms (each in [0,1], 0 = identity). B3, via part masks. */
export interface EnhanceParams {
  eye: number;
  lip: number;
  hair: number;
}

export function toEnhanceParams(
  sliders: Record<SliderKey, number>
): EnhanceParams {
  return {
    eye: sliders.eye / 100,
    lip: sliders.lip / 100,
    hair: sliders.hair / 100,
  };
}

/**
 * Geometry-warp amounts (each in [0,1], 0 = identity). G1 — turned into
 * deformation fields per face by lib/face/warpFields.ts.
 */
export interface WarpParams {
  eye: number; // eye enlarge
  noseSlim: number;
  noseLift: number;
  faceSlim: number;
  chin: number; // V-line chin
}

export function toWarpParams(sliders: Record<SliderKey, number>): WarpParams {
  return {
    eye: sliders.eyeSize / 100,
    noseSlim: sliders.noseSlim / 100,
    noseLift: sliders.noseLift / 100,
    faceSlim: sliders.faceSlim / 100,
    chin: sliders.chinV / 100,
  };
}

/** Cinematic present-pass uniforms (each in [0,1], 0 = identity). M4. */
export interface CinematicParams {
  lutAmount: number;
  vignette: number;
  grain: number;
}

export function toCinematicParams(
  sliders: Record<SliderKey, number>
): CinematicParams {
  return {
    lutAmount: sliders.lutIntensity / 100,
    vignette: sliders.vignette / 100,
    grain: sliders.grain / 100,
  };
}
