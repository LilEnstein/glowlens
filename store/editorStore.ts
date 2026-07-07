import { create } from "zustand";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { LoadedImage } from "@/lib/imageDecode";
import { buildSkinMask } from "@/lib/face/skinMask";

function centroidOf(face: NormalizedLandmark[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const p of face) {
    x += p.x;
    y += p.y;
  }
  return { x: x / face.length, y: y / face.length };
}

/**
 * Build the skin mask for the current faces. When a face is selected, only
 * that face is masked (edit one person); otherwise all faces (union).
 */
function buildMaskFor(
  image: LoadedImage | null,
  faces: NormalizedLandmark[][],
  selectedFace: number | null
): HTMLCanvasElement | null {
  if (!image || faces.length === 0) return null;
  const use =
    selectedFace != null && faces[selectedFace]
      ? [faces[selectedFace]]
      : faces;
  return buildSkinMask(use, image.previewWidth, image.previewHeight);
}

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

/** Face detection lifecycle for the current image. */
export type FaceStatus =
  | "idle"
  | "loading-model"
  | "detecting"
  | "done"
  | "none"
  | "error";

export interface EditorState {
  image: LoadedImage | null;
  status: LoadStatus;
  notice: string | null;
  glSupported: boolean;
  showOriginal: boolean; // compare before/after (M5)
  sliders: Record<SliderKey, number>;
  lutId: string | null;

  // Face pipeline (M2). One NormalizedLandmark[] (478 pts) per detected face.
  faces: NormalizedLandmark[][];
  hasFace: boolean;
  faceStatus: FaceStatus;
  showLandmarks: boolean; // debug overlay toggle
  selectedFace: number | null; // null = all faces (union mask)
  markMode: boolean; // click-to-mark-a-face mode

  // Skin mask (M3): grayscale canvas at preview resolution, white = skin.
  mask: HTMLCanvasElement | null;

  // View transform (display only; not baked into export). Pan in clip space.
  zoom: number;
  panX: number;
  panY: number;

  setImage: (img: LoadedImage) => void;
  /** Swap the image in place (rotate) — keeps slider edits, re-detects. */
  replaceImage: (img: LoadedImage) => void;
  clearImage: () => void;
  setStatus: (s: LoadStatus) => void;
  setNotice: (n: string | null) => void;
  setGlSupported: (v: boolean) => void;
  setShowOriginal: (v: boolean) => void;
  setSlider: (key: SliderKey, value: number) => void;
  resetSlider: (key: SliderKey) => void;
  resetAll: () => void;
  setLut: (id: string | null) => void;

  setFaceStatus: (s: FaceStatus) => void;
  setFaceResult: (faces: NormalizedLandmark[][]) => void;
  addFace: (face: NormalizedLandmark[]) => void;
  setSelectedFace: (i: number | null) => void;
  setMarkMode: (v: boolean) => void;
  setShowLandmarks: (v: boolean) => void;
  setMask: (mask: HTMLCanvasElement | null) => void;

  setZoom: (zoom: number) => void;
  setPan: (panX: number, panY: number) => void;
  resetView: () => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  image: null,
  status: "idle",
  notice: null,
  glSupported: true,
  showOriginal: false,
  sliders: { ...SLIDER_DEFAULTS },
  lutId: null,

  faces: [],
  hasFace: false,
  faceStatus: "idle",
  showLandmarks: false,
  selectedFace: null,
  markMode: false,
  mask: null,
  zoom: 1,
  panX: 0,
  panY: 0,

  setImage: (img) =>
    set(() => ({
      image: img,
      status: "ready",
      // fresh image → fresh edit + fresh face detection
      sliders: { ...SLIDER_DEFAULTS },
      lutId: null,
      faces: [],
      hasFace: false,
      faceStatus: "idle",
      selectedFace: null,
      markMode: false,
      mask: null,
      zoom: 1,
      panX: 0,
      panY: 0,
    })),
  replaceImage: (img) =>
    set({
      // rotation: new pixels + re-detect, but keep the user's slider edits
      image: img,
      faces: [],
      hasFace: false,
      faceStatus: "idle",
      selectedFace: null,
      mask: null,
      zoom: 1,
      panX: 0,
      panY: 0,
    }),
  clearImage: () =>
    set({
      image: null,
      status: "idle",
      faces: [],
      hasFace: false,
      faceStatus: "idle",
      selectedFace: null,
      markMode: false,
      mask: null,
      zoom: 1,
      panX: 0,
      panY: 0,
    }),
  setStatus: (status) => set({ status }),
  setNotice: (notice) => set({ notice }),
  setGlSupported: (glSupported) => set({ glSupported }),
  setShowOriginal: (showOriginal) => set({ showOriginal }),
  setSlider: (key, value) =>
    set((s) => ({ sliders: { ...s.sliders, [key]: value } })),
  resetSlider: (key) =>
    set((s) => ({ sliders: { ...s.sliders, [key]: SLIDER_DEFAULTS[key] } })),
  resetAll: () => set({ sliders: { ...SLIDER_DEFAULTS }, lutId: null }),
  setLut: (lutId) => set({ lutId }),

  setFaceStatus: (faceStatus) => set({ faceStatus }),
  setFaceResult: (faces) =>
    set((s) => ({
      faces,
      hasFace: faces.length > 0,
      faceStatus: faces.length > 0 ? "done" : "none",
      selectedFace: null,
      mask: buildMaskFor(s.image, faces, null),
    })),
  addFace: (face) =>
    set((s) => {
      const c = centroidOf(face);
      const dup = s.faces.some((f) => {
        const e = centroidOf(f);
        return Math.hypot(e.x - c.x, e.y - c.y) < 0.05;
      });
      if (dup) return {};
      const faces = [...s.faces, face];
      return {
        faces,
        hasFace: true,
        faceStatus: "done",
        mask: buildMaskFor(s.image, faces, s.selectedFace),
      };
    }),
  setSelectedFace: (selectedFace) =>
    set((s) => ({
      selectedFace,
      mask: buildMaskFor(s.image, s.faces, selectedFace),
    })),
  setMarkMode: (markMode) => set({ markMode }),
  setShowLandmarks: (showLandmarks) => set({ showLandmarks }),
  setMask: (mask) => set({ mask }),

  setZoom: (zoom) => set({ zoom }),
  setPan: (panX, panY) => set({ panX, panY }),
  resetView: () => set({ zoom: 1, panX: 0, panY: 0 }),
}));
