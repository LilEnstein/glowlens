# CLAUDE.md — GlowLens

Client-side portrait beautifier (Hypic-style): smooth/whiten skin, color, cinematic —
**100% in the browser** (WebGL2 + MediaPipe WASM), no backend, no upload. Images never
leave the device.

- **Full idea/spec:** [glowlens-app-spec.md](glowlens-app-spec.md)
- **Build roadmap (source of truth for milestones):** [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)

## Stack
Next 16 (App Router, static export `output: "export"`) · React 19 · TypeScript ·
Tailwind v4 (CSS config in `app/globals.css`, no `tailwind.config`) · Zustand 5 ·
`@mediapipe/tasks-vision` (Face Landmarker) · hand-written WebGL2 GLSL ES 3.00 shaders.

## Commands
```bash
npm run dev      # predev fetches MediaPipe assets, then next dev (localhost:3000)
npm run build    # prebuild fetches assets, then static export -> out/
npm run setup:models  # copy wasm from node_modules + download face_landmarker.task -> public/models/
npx tsc --noEmit # typecheck
npx eslint .     # lint (note: `next lint` is removed in Next 16)
```

## Architecture — the render pipeline is the core
Heavy work (face detect, mask) runs **once on image load**. Dragging a slider only
updates uniforms + re-renders. See DEVELOPMENT_PLAN §0 for the decisions below.

- **`lib/gl/renderer.ts`** — `GlRenderer`: WebGL2 program(s), a single reusable
  full-screen quad VAO, texture upload, fit-contain draw. Grows into multi-pass
  FBO ping-pong (blur→skin→color→lut) as milestones land.
- **`lib/gl/shaders/*.ts`** — shaders are **TS string exports** (not `.glsl` files) to
  avoid bundler raw-loader config. `fullscreen.ts` = shared vertex (has `u_scale`
  for letterbox). Each pass adds a `*.frag`.
- **`components/EditorCanvas.tsx`** — the **single rAF loop**. It observes the store
  via vanilla `useEditorStore.subscribe` (NOT a React hook) → sets a `dirty` flag →
  renders ≤once per frame reading `getState()`. Dragging a slider does not cause React
  reconciliation of the canvas. This is the real-time backbone.
- **`store/editorStore.ts`** — Zustand: image, slider values (+defaults), lut, faces.
- **`lib/adjustments.ts`** — maps raw slider values (−100..100) → normalized shader
  uniforms. Keep mapping here; keep shaders identity-at-zero.
- **`lib/imageDecode.ts`** — full-res bitmap (for export) + ≤1600px preview bitmap
  (for editing). Face/mask work uses the preview (landmarks are normalized → res-independent).
- **`lib/face/`** — MediaPipe wrappers (lazy singletons) + skin mask (M3). Detection is
  **two-stage**: FaceLandmarker on the whole frame, then a BlazeFace bbox sweep over
  overlapping tiles → landmark enlarged crops → map back (catches small faces in group
  shots). See DEVELOPMENT_PLAN §5b.

## Conventions & gotchas
- **Coordinate flip-Y:** textures upload with `UNPACK_FLIP_Y_WEBGL` so the image renders
  upright. MediaPipe landmarks are normalized `[0,1]`, origin **top-left**. Overlays that
  draw on a 2D canvas over the upright image use top-left mapping directly (no flip). Keep
  this consistent — it's the #1 trap.
- **Identity at zero:** every adjustment must be a no-op at slider 0 so the base image is
  untouched until edited.
- **Self-hosted models:** `public/models/` is git-ignored and populated by
  `scripts/fetch-mediapipe.mjs` (runs on predev/prebuild). No third-party CDN (spec §7.1).
- **Static export:** no server code / API routes. Everything is client-side.

## Milestones (see DEVELOPMENT_PLAN for detail)
- **M0 ✅** I/O (drag/drop/paste), decode, WebGL passthrough, export.
- **M1 ✅** Real-time color pass (brightness/contrast/temp/tint/saturation) + rAF loop + sliders.
- **M2 🔜** MediaPipe Face Landmarker (lazy, self-hosted), detect once on load, debug overlay.
- **M3** Skin mask + smooth/whiten/even-tone (highest risk). · **M3.5** Auto.
- **M4** LUT/cinematic. · **M5** compare/reset/no-face/mobile. · **M6** full-res export.
