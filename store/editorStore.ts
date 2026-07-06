import { create } from "zustand";
import type { LoadedImage } from "@/lib/imageDecode";

/**
 * All adjustable values. Skin group applies only to the skin mask (M3);
 * color group applies to the whole image (M1); cinematic group is M4.
 * At M0 these exist but are not yet wired to the renderer.
 */
export type SliderKey =
  // Skin (0..100, default 0)
  | "smooth"
  | "whiten"
  | "evenTone"
  // Color (−100..100, default 0)
  | "brightness"
  | "contrast"
  | "temperature"
  | "tint"
  | "saturation"
  // Cinematic (0..100, default 0)
  | "lutIntensity"
  | "vignette"
  | "grain";

export const SLIDER_DEFAULTS: Record<SliderKey, number> = {
  smooth: 0,
  whiten: 0,
  evenTone: 0,
  brightness: 0,
  contrast: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
  lutIntensity: 0,
  vignette: 0,
  grain: 0,
};

export type LoadStatus = "idle" | "decoding" | "ready" | "error";

export interface EditorState {
  image: LoadedImage | null;
  status: LoadStatus;
  notice: string | null;
  glSupported: boolean;
  hasFace: boolean; // set by the face pipeline (M2/M3)
  showOriginal: boolean; // compare before/after (M5)
  sliders: Record<SliderKey, number>;
  lutId: string | null;

  setImage: (img: LoadedImage) => void;
  clearImage: () => void;
  setStatus: (s: LoadStatus) => void;
  setNotice: (n: string | null) => void;
  setGlSupported: (v: boolean) => void;
  setHasFace: (v: boolean) => void;
  setShowOriginal: (v: boolean) => void;
  setSlider: (key: SliderKey, value: number) => void;
  resetSlider: (key: SliderKey) => void;
  resetAll: () => void;
  setLut: (id: string | null) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  image: null,
  status: "idle",
  notice: null,
  glSupported: true,
  hasFace: false,
  showOriginal: false,
  sliders: { ...SLIDER_DEFAULTS },
  lutId: null,

  setImage: (img) =>
    set(() => ({
      image: img,
      status: "ready",
      // fresh image → fresh edit
      sliders: { ...SLIDER_DEFAULTS },
      lutId: null,
      hasFace: false,
    })),
  clearImage: () => set({ image: null, status: "idle", hasFace: false }),
  setStatus: (status) => set({ status }),
  setNotice: (notice) => set({ notice }),
  setGlSupported: (glSupported) => set({ glSupported }),
  setHasFace: (hasFace) => set({ hasFace }),
  setShowOriginal: (showOriginal) => set({ showOriginal }),
  setSlider: (key, value) =>
    set((s) => ({ sliders: { ...s.sliders, [key]: value } })),
  resetSlider: (key) =>
    set((s) => ({ sliders: { ...s.sliders, [key]: SLIDER_DEFAULTS[key] } })),
  resetAll: () => set({ sliders: { ...SLIDER_DEFAULTS }, lutId: null }),
  setLut: (lutId) => set({ lutId }),
}));
