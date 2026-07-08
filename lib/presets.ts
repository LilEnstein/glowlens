import type { MakeupState } from "@/lib/makeup";
import type { SliderKey } from "@/store/editorStore";

/**
 * Composite look presets (B5) — one tap sets a full stack: skin + detail +
 * light + color sliders, makeup, and a cinematic LUT (exactly the "component
 * table" idea from the project brief, e.g. "Korean tone makeup"). Applying a
 * preset resets to defaults first, then the user keeps editing from there.
 *
 * Source of truth for the UI; a preset is just data, so contributing one is a
 * single entry here (and the JSON mirror in public/presets/ for reference).
 */
export interface Preset {
  id: string;
  name: string;
  blurb: string;
  sliders: Partial<Record<SliderKey, number>>;
  makeup: Partial<MakeupState>;
  lutId: string | null;
}

export const PRESETS: Preset[] = [
  {
    id: "korean-pastel",
    name: "Tone Hàn Pastel",
    blurb: "Da sáng mịn, má–môi hồng pastel",
    sliders: {
      smooth: 35,
      whiten: 22,
      evenTone: 22,
      redness: 20,
      shadowLift: 12,
      highlightRecovery: 8,
      eye: 15,
      lip: 18,
      brightness: 6,
      saturation: 6,
      lutIntensity: 35,
    },
    makeup: {
      lipColor: "#e0697e",
      lipAmount: 34,
      blushColor: "#f0959f",
      blushAmount: 30,
      eyeshadowColor: "#9a6274",
      eyeshadowAmount: 20,
      eyelinerAmount: 25,
    },
    lutId: "clean-bright",
  },
  {
    id: "film-warm-beauty",
    name: "Film Ấm",
    blurb: "Nắng ấm, hạt phim nhẹ, môi đỏ trầm",
    sliders: {
      smooth: 30,
      whiten: 12,
      evenTone: 20,
      redness: 15,
      shadowLift: 15,
      temperature: 12,
      contrast: 6,
      lip: 12,
      lutIntensity: 55,
      vignette: 20,
      grain: 12,
    },
    makeup: {
      lipColor: "#c8425f",
      lipAmount: 24,
      blushColor: "#e87a8f",
      blushAmount: 18,
    },
    lutId: "film-warm",
  },
  {
    id: "clean-studio",
    name: "Studio Sạch",
    blurb: "Da đều, mắt nét, màu trung tính",
    sliders: {
      smooth: 26,
      whiten: 14,
      evenTone: 26,
      redness: 24,
      highlightRecovery: 15,
      shadowLift: 10,
      eye: 22,
      contrast: 5,
      lutIntensity: 18,
    },
    makeup: {
      lipColor: "#c8425f",
      lipAmount: 12,
      blushColor: "#e87a8f",
      blushAmount: 8,
    },
    lutId: "clean-bright",
  },
  {
    id: "moody-film",
    name: "Điện ảnh Trầm",
    blurb: "Tương phản sâu, tối lạnh, môi đậm",
    sliders: {
      smooth: 24,
      evenTone: 18,
      redness: 15,
      contrast: 10,
      highlightRecovery: 10,
      eye: 18,
      lip: 12,
      lutIntensity: 60,
      vignette: 30,
      grain: 10,
    },
    makeup: {
      lipColor: "#a83250",
      lipAmount: 26,
      eyeshadowColor: "#7a5a86",
      eyeshadowAmount: 18,
      eyelinerAmount: 30,
    },
    lutId: "moody-dark",
  },
];
