# CLAUDE.md — GlowLens

Client-side portrait beautifier (Hypic-style): smooth/whiten skin, color, cinematic —
**100% in the browser** (WebGL2 + MediaPipe WASM), no backend, no upload. Images never
leave the device.

- **Full idea/spec:** [glowlens-app-spec.md](glowlens-app-spec.md)
- **Build roadmap (source of truth for milestones):** [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)

## Stack
Next 16 (App Router, static export `output: "export"`) · React 19 · TypeScript ·
Tailwind v4 (CSS config in `app/globals.css`, no `tailwind.config`) · Zustand 5 ·
`@mediapipe/tasks-vision` (Face Landmarker + BlazeFace + ImageSegmenter multiclass) ·
hand-written WebGL2 GLSL ES 3.00 shaders. No other ML deps — no YOLO/BiSeNet/diffusion.
LUTs are real PNG assets baked by `scripts/generate-luts.mjs` (dependency-free PNG encoder).

## Commands
```bash
npm run dev      # predev fetches MediaPipe assets, then next dev (localhost:3000)
npm run build    # prebuild fetches assets, then static export -> out/
npm run setup:models  # wasm + face_landmarker.task + blazeface + selfie_multiclass -> public/models/
npm run setup:luts    # bake the 6 cinematic LUT PNGs + luts.json -> public/luts/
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
- **M2 ✅** Face Landmarker + two-stage detection + manual Face ID / per-face selection.
- **M3 ✅** Skin mask (landmark polygon) + smooth/whiten/even-tone passes. · **M3.5** Auto.
- **M4 ✅** LUT/cinematic (6 PNG LUTs + picker + vignette/grain). · **M5** compare/reset/
  no-face/mobile. · **M6 ✅** full-res export (`GlRenderer.exportFullRes()` replays the whole
  pipeline on the full-res bitmap; fixed-tap kernels scale by `detailScale` so smoothing/
  sharpening match the preview; present pass runs with `u_flip=0` → readPixels stays upright).
- **B1–B5 ✅** (DEVELOPMENT_PLAN §5c) multi-region beauty pipeline: **B1** face parsing
  (ImageSegmenter multiclass refines skin mask + landmark part masks: lips/eyes/brows/iris/
  teeth/cheeks/lid/lash, packed into 3 RGB textures), **B2** skin+lighting analysis → Auto +
  shadow-lift/highlight/redness sliders, **B3** eye/lip/hair enhancement, **B4** makeup
  rendering (lipstick/blush/eyeshadow/eyeliner), **B5** composite preset filters (`lib/presets.ts`,
  e.g. "Tone Hàn Pastel"). Deliberately excluded as infeasible client-side: diffusion refinement,
  GAN retouch, flyaway removal.
- **G1 ✅** (DEVELOPMENT_PLAN §5d) geometry warp: eye enlarge / nose slim+lift / face slim /
  V-line chin via landmark-derived liquify fields (`lib/face/warpFields.ts` +
  `lib/gl/shaders/warp.ts`), inverse-mapped in one fragment pass — no AI, no mesh.
  **G2/G3 🔜** BYOK AI (advisor JSON via Gemini/Ollama; pixel refinement via
  Gemini image gen, opt-in, crop+mask only) — read §5d before touching `lib/ai/`.
- **Render pipeline order** (`lib/gl/renderer.ts`): blur → skin → enhance → makeup → color →
  warp → cinematic present (LUT+vignette+grain, the one place the image flips for display +
  letterboxes). Every pass is identity-at-zero and skipped when its inputs are neutral.
  The warp pass runs **last** on purpose: skin/part masks are consumed before any pixel
  moves, so they never misalign with the image.
