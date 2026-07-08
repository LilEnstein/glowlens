import type { GlRenderer } from "./renderer";

/**
 * Module-level handle to the single live GlRenderer, set by EditorCanvas while
 * mounted. Lets UI outside the canvas (e.g. the "commit this face" button) run
 * a one-off GPU op like bakeFacePasses() without threading the instance through
 * React. There is only ever one canvas/renderer.
 */
export const rendererHandle: { current: GlRenderer | null } = { current: null };
