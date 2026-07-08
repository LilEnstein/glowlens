import { create } from "zustand";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { LoadedImage } from "@/lib/imageDecode";
import { buildSkinMask } from "@/lib/face/skinMask";
import { buildPartMasks, type PartMasks } from "@/lib/face/partMasks";
import { DEFAULT_MAKEUP, type MakeupState } from "@/lib/makeup";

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
 * The faces edits apply to. When a face is selected, only that face (edit one
 * person); otherwise all faces (union). Shared by mask building (here) and
 * the geometry-warp fields (EditorCanvas → lib/face/warpFields.ts).
 */
export function facesInUse(
  faces: NormalizedLandmark[][],
  selectedFace: number | null
): NormalizedLandmark[][] {
  return selectedFace != null && faces[selectedFace]
    ? [faces[selectedFace]]
    : faces;
}

function buildMaskFor(
  image: LoadedImage | null,
  faces: NormalizedLandmark[][],
  selectedFace: number | null,
  segSkin: HTMLCanvasElement | null
): HTMLCanvasElement | null {
  if (!image || faces.length === 0) return null;
  return buildSkinMask(
    facesInUse(faces, selectedFace),
    image.previewWidth,
    image.previewHeight,
    segSkin
  );
}

function buildPartsFor(
  image: LoadedImage | null,
  faces: NormalizedLandmark[][],
  selectedFace: number | null
): PartMasks | null {
  if (!image || faces.length === 0) return null;
  return buildPartMasks(
    facesInUse(faces, selectedFace),
    image.previewWidth,
    image.previewHeight
  );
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
  | "redness" // redness reduction (B2), skin-only
  | "brighten" // natural skin relight (§5e), skin-only
  // Detail enhancement (0..100, default 0) — B3
  | "eye"
  | "lip"
  | "hair"
  // Geometry shape (0..100, default 0) — G1 warp pass
  | "eyeSize"
  | "noseSlim"
  | "noseLift"
  | "faceSlim"
  | "chinV"
  // Color (−100..100, default 0)
  | "brightness"
  | "contrast"
  | "temperature"
  | "tint"
  | "saturation"
  // Light recovery (0..100, default 0) — whole image (B2)
  | "shadowLift"
  | "highlightRecovery"
  // Cinematic (0..100, default 0)
  | "lutIntensity"
  | "vignette"
  | "grain";

/**
 * Per-face beauty sliders — the ones a "commit this face" bake writes into the
 * pixels and then clears (multi-person workflow). Whole-photo color/cinematic
 * sliders are deliberately excluded: they're finishing effects applied once,
 * not baked per person.
 */
export const FACE_SLIDER_KEYS: readonly SliderKey[] = [
  "smooth",
  "whiten",
  "evenTone",
  "redness",
  "brighten",
  "eye",
  "lip",
  "hair",
  "eyeSize",
  "noseSlim",
  "noseLift",
  "faceSlim",
  "chinV",
];

/** How many commits back the undo stack keeps. */
const HISTORY_CAP = 8;

export const SLIDER_DEFAULTS: Record<SliderKey, number> = {
  smooth: 0,
  whiten: 0,
  evenTone: 0,
  redness: 0,
  brighten: 0,
  eye: 0,
  lip: 0,
  hair: 0,
  eyeSize: 0,
  noseSlim: 0,
  noseLift: 0,
  faceSlim: 0,
  chinV: 0,
  brightness: 0,
  contrast: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
  shadowLift: 0,
  highlightRecovery: 0,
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

/** One undoable step: the state as it was before a per-face commit. */
export interface CommitSnapshot {
  image: LoadedImage;
  sliders: Record<SliderKey, number>;
  makeup: MakeupState;
  lutId: string | null;
  selectedFace: number | null;
}

export interface EditorState {
  image: LoadedImage | null;
  status: LoadStatus;
  notice: string | null;
  glSupported: boolean;
  showOriginal: boolean; // compare before/after (M5)
  sliders: Record<SliderKey, number>;
  makeup: MakeupState; // B4
  lutId: string | null;

  // Undo stack of per-face commits (baked pixels + the params at commit time).
  history: CommitSnapshot[];

  // Face pipeline (M2). One NormalizedLandmark[] (478 pts) per detected face.
  faces: NormalizedLandmark[][];
  hasFace: boolean;
  faceStatus: FaceStatus;
  showLandmarks: boolean; // debug overlay toggle
  selectedFace: number | null; // null = all faces (union mask)
  markMode: boolean; // click-to-mark-a-face mode

  // Skin mask (M3): grayscale canvas at preview resolution, white = skin.
  mask: HTMLCanvasElement | null;

  // Face parsing (B1). Part masks packed RGB (see lib/face/partMasks.ts) +
  // segmentation coverage. All at preview resolution, null until built.
  partsA: HTMLCanvasElement | null;
  partsB: HTMLCanvasElement | null;
  partsC: HTMLCanvasElement | null;
  segSkin: HTMLCanvasElement | null;
  hairMask: HTMLCanvasElement | null;
  showParts: boolean; // debug overlay for the parsed regions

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
  /** Apply several slider values at once (Auto preset / preset picker). */
  applySliders: (values: Partial<Record<SliderKey, number>>) => void;
  setMakeup: (values: Partial<MakeupState>) => void;
  resetSlider: (key: SliderKey) => void;
  resetAll: () => void;
  setLut: (id: string | null) => void;

  /**
   * Commit the current per-face edits: `baked` is the preview bitmap with skin/
   * enhance/makeup/shape already rendered in. Becomes the new base, the face
   * sliders + makeup reset for the next person, and the prior state is pushed
   * onto the undo stack. Whole-photo color/cinematic sliders are kept live.
   */
  commitFaceEdits: (baked: ImageBitmap) => void;
  /** Revert the most recent commit (restore its base image + params). */
  undoCommit: () => void;

  setFaceStatus: (s: FaceStatus) => void;
  setFaceResult: (faces: NormalizedLandmark[][]) => void;
  addFace: (face: NormalizedLandmark[]) => void;
  setSelectedFace: (i: number | null) => void;
  setMarkMode: (v: boolean) => void;
  setShowLandmarks: (v: boolean) => void;
  setMask: (mask: HTMLCanvasElement | null) => void;

  /** Store segmentation results (B1) and re-refine the skin mask with them. */
  setParseResult: (
    segSkin: HTMLCanvasElement,
    hairMask: HTMLCanvasElement
  ) => void;
  setShowParts: (v: boolean) => void;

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
  makeup: { ...DEFAULT_MAKEUP },
  lutId: null,
  history: [],

  faces: [],
  hasFace: false,
  faceStatus: "idle",
  showLandmarks: false,
  selectedFace: null,
  markMode: false,
  mask: null,
  partsA: null,
  partsB: null,
  partsC: null,
  segSkin: null,
  hairMask: null,
  showParts: false,
  zoom: 1,
  panX: 0,
  panY: 0,

  setImage: (img) =>
    set(() => ({
      image: img,
      status: "ready",
      // fresh image → fresh edit + fresh face detection
      sliders: { ...SLIDER_DEFAULTS },
      makeup: { ...DEFAULT_MAKEUP },
      lutId: null,
      history: [],
      faces: [],
      hasFace: false,
      faceStatus: "idle",
      selectedFace: null,
      markMode: false,
      mask: null,
      partsA: null,
      partsB: null,
      partsC: null,
      segSkin: null,
      hairMask: null,
      zoom: 1,
      panX: 0,
      panY: 0,
    })),
  replaceImage: (img) =>
    set({
      // rotation: new pixels + re-detect, but keep the user's slider edits.
      // Prior commits were baked at the old orientation — drop the undo stack.
      image: img,
      history: [],
      faces: [],
      hasFace: false,
      faceStatus: "idle",
      selectedFace: null,
      mask: null,
      partsA: null,
      partsB: null,
      partsC: null,
      segSkin: null,
      hairMask: null,
      zoom: 1,
      panX: 0,
      panY: 0,
    }),
  clearImage: () =>
    set({
      image: null,
      status: "idle",
      history: [],
      faces: [],
      hasFace: false,
      faceStatus: "idle",
      selectedFace: null,
      markMode: false,
      mask: null,
      partsA: null,
      partsB: null,
      partsC: null,
      segSkin: null,
      hairMask: null,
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
  applySliders: (values) =>
    set((s) => ({ sliders: { ...s.sliders, ...values } })),
  setMakeup: (values) =>
    set((s) => ({ makeup: { ...s.makeup, ...values } })),
  resetSlider: (key) =>
    set((s) => ({ sliders: { ...s.sliders, [key]: SLIDER_DEFAULTS[key] } })),
  resetAll: () =>
    set({
      sliders: { ...SLIDER_DEFAULTS },
      makeup: { ...DEFAULT_MAKEUP },
      lutId: null,
    }),
  setLut: (lutId) => set({ lutId }),

  commitFaceEdits: (baked) =>
    set((s) => {
      if (!s.image) return {};
      const snapshot: CommitSnapshot = {
        image: s.image,
        sliders: { ...s.sliders },
        makeup: { ...s.makeup },
        lutId: s.lutId,
        selectedFace: s.selectedFace,
      };
      // New base = same image with the baked preview swapped in. fullBitmap stays
      // the original (full-res export replays commits — M6); preview drives edits.
      const newImage: LoadedImage = { ...s.image, previewBitmap: baked };
      const sliders = { ...s.sliders };
      for (const k of FACE_SLIDER_KEYS) sliders[k] = SLIDER_DEFAULTS[k];
      // Landmarks are unchanged, so rebuild masks/parts for the union of faces.
      const parts = buildPartsFor(newImage, s.faces, null);
      return {
        image: newImage,
        history: [...s.history, snapshot].slice(-HISTORY_CAP),
        sliders,
        makeup: { ...DEFAULT_MAKEUP },
        selectedFace: null,
        mask: buildMaskFor(newImage, s.faces, null, s.segSkin),
        partsA: parts?.partsA ?? null,
        partsB: parts?.partsB ?? null,
        partsC: parts?.partsC ?? null,
      };
    }),
  undoCommit: () =>
    set((s) => {
      const snap = s.history[s.history.length - 1];
      if (!snap) return {};
      const parts = buildPartsFor(snap.image, s.faces, snap.selectedFace);
      return {
        image: snap.image,
        sliders: { ...snap.sliders },
        makeup: { ...snap.makeup },
        lutId: snap.lutId,
        selectedFace: snap.selectedFace,
        history: s.history.slice(0, -1),
        mask: buildMaskFor(snap.image, s.faces, snap.selectedFace, s.segSkin),
        partsA: parts?.partsA ?? null,
        partsB: parts?.partsB ?? null,
        partsC: parts?.partsC ?? null,
      };
    }),

  setFaceStatus: (faceStatus) => set({ faceStatus }),
  setFaceResult: (faces) =>
    set((s) => {
      // New face set invalidates old segmentation; it re-arrives via setParseResult.
      const parts = buildPartsFor(s.image, faces, null);
      return {
        faces,
        hasFace: faces.length > 0,
        faceStatus: faces.length > 0 ? "done" : "none",
        selectedFace: null,
        segSkin: null,
        hairMask: null,
        mask: buildMaskFor(s.image, faces, null, null),
        partsA: parts?.partsA ?? null,
        partsB: parts?.partsB ?? null,
        partsC: parts?.partsC ?? null,
      };
    }),
  addFace: (face) =>
    set((s) => {
      const c = centroidOf(face);
      const dup = s.faces.some((f) => {
        const e = centroidOf(f);
        return Math.hypot(e.x - c.x, e.y - c.y) < 0.05;
      });
      if (dup) return {};
      const faces = [...s.faces, face];
      const parts = buildPartsFor(s.image, faces, s.selectedFace);
      return {
        faces,
        hasFace: true,
        faceStatus: "done",
        mask: buildMaskFor(s.image, faces, s.selectedFace, s.segSkin),
        partsA: parts?.partsA ?? null,
        partsB: parts?.partsB ?? null,
        partsC: parts?.partsC ?? null,
      };
    }),
  setSelectedFace: (selectedFace) =>
    set((s) => {
      const parts = buildPartsFor(s.image, s.faces, selectedFace);
      return {
        selectedFace,
        mask: buildMaskFor(s.image, s.faces, selectedFace, s.segSkin),
        partsA: parts?.partsA ?? null,
        partsB: parts?.partsB ?? null,
        partsC: parts?.partsC ?? null,
      };
    }),
  setMarkMode: (markMode) => set({ markMode }),
  setShowLandmarks: (showLandmarks) => set({ showLandmarks }),
  setMask: (mask) => set({ mask }),

  setParseResult: (segSkin, hairMask) =>
    set((s) => ({
      segSkin,
      hairMask,
      // Re-refine the skin mask now that we know true skin vs hair/clothes/bg.
      mask: buildMaskFor(s.image, s.faces, s.selectedFace, segSkin),
    })),
  setShowParts: (showParts) => set({ showParts }),

  setZoom: (zoom) => set({ zoom }),
  setPan: (panX, panY) => set({ panX, panY }),
  resetView: () => set({ zoom: 1, panX: 0, panY: 0 }),
}));
