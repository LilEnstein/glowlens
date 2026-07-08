import {
  toCinematicParams,
  toColorParams,
  toEnhanceParams,
  toSkinParams,
  toWarpParams,
} from "@/lib/adjustments";
import { toMakeupParams } from "@/lib/makeup";
import { buildWarpFields } from "@/lib/face/warpFields";
import { facesInUse, type EditorState } from "@/store/editorStore";
import type { GlRenderer } from "./renderer";

/**
 * Push all per-frame adjustment params from the store state onto the renderer.
 * Shared by the rAF loop (EditorCanvas) and the per-person commit (ControlPanel)
 * so a bake reflects exactly what's on screen. Does NOT touch image/mask/parts/
 * lut textures or the view transform — those are handled where they're needed.
 */
export function applyAdjustments(r: GlRenderer, state: EditorState): void {
  r.setColorParams(toColorParams(state.sliders));
  r.setSkinParams(toSkinParams(state.sliders));
  r.setEnhanceParams(toEnhanceParams(state.sliders));
  r.setMakeupParams(toMakeupParams(state.makeup));
  r.setWarpFields(
    state.image && state.faces.length > 0
      ? buildWarpFields(
          facesInUse(state.faces, state.selectedFace),
          toWarpParams(state.sliders),
          state.image.previewWidth / state.image.previewHeight
        )
      : null
  );
  r.setCinematicParams(toCinematicParams(state.sliders));
}
