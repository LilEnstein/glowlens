"use client";

import { useEffect, useRef } from "react";
import { toColorParams, toSkinParams } from "@/lib/adjustments";
import { GlRenderer } from "@/lib/gl/renderer";
import { detectFaceAt } from "@/lib/face/landmarker";
import { faceBounds, pointInBounds } from "@/lib/face/faceBounds";
import type { LoadedImage } from "@/lib/imageDecode";
import { computeDisplayRect } from "@/lib/viewTransform";
import { useEditorStore } from "@/store/editorStore";

/**
 * WebGL2 canvas + the single real-time render loop.
 *
 * The loop renders at most once per animation frame and only when something
 * changed (dirty flag). Store changes are observed via the vanilla
 * `subscribe` — NOT a React subscription — so dragging a slider does not
 * trigger React reconciliation here; it just flags dirty and the next frame
 * reads the latest values with `getState()`. This is the "≤1 render/frame,
 * not per input event" rule from the plan (§0.4).
 */
export default function EditorCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glSupported = useEditorStore((s) => s.glSupported);
  const setGlSupported = useEditorStore((s) => s.setGlSupported);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2", {
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      setGlSupported(false);
      return;
    }

    let renderer: GlRenderer;
    try {
      renderer = new GlRenderer(gl);
    } catch (err) {
      console.error(err);
      setGlSupported(false);
      return;
    }

    let dirty = true;
    let raf = 0;
    let dragging = false;
    let lastImage: LoadedImage | null = null;
    let lastMask: HTMLCanvasElement | null = null;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const frame = () => {
      if (dirty) {
        dirty = false;
        const state = useEditorStore.getState();

        if (state.image !== lastImage) {
          lastImage = state.image;
          if (state.image) renderer.setImage(state.image.previewBitmap);
          else renderer.clearImage();
        }
        if (state.mask !== lastMask) {
          lastMask = state.mask;
          renderer.setMask(state.mask);
        }

        canvas.style.cursor = state.markMode
          ? "crosshair"
          : state.zoom > 1
            ? dragging
              ? "grabbing"
              : "grab"
            : "default";

        syncSize();
        renderer.setColorParams(toColorParams(state.sliders));
        renderer.setSkinParams(toSkinParams(state.sliders));
        renderer.setViewParams(state.zoom, state.panX, state.panY);
        renderer.render(canvas.width, canvas.height);
      }
      raf = requestAnimationFrame(frame);
    };

    const markDirty = () => {
      dirty = true;
    };

    // Wheel to zoom (1×–8×); pointer-drag to pan when zoomed in.
    const onWheel = (e: WheelEvent) => {
      if (!useEditorStore.getState().image) return;
      e.preventDefault();
      const store = useEditorStore.getState();
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const next = Math.min(8, Math.max(1, store.zoom * factor));
      if (next <= 1) store.resetView();
      else store.setZoom(next);
    };

    let lastX = 0;
    let lastY = 0;
    let downX = 0;
    let downY = 0;
    let moved = false;

    // A click (no drag): select the face under the cursor (toggle), or in mark
    // mode landmark a face at that point and add it.
    const handleClick = (clientX: number, clientY: number) => {
      const st = useEditorStore.getState();
      if (!st.image) return;
      const rect = canvas.getBoundingClientRect();
      const dr = computeDisplayRect(
        st.image.fullWidth,
        st.image.fullHeight,
        rect.width,
        rect.height,
        st.zoom,
        st.panX,
        st.panY
      );
      const nx = (clientX - rect.left - dr.offsetX) / dr.drawW;
      const ny = (clientY - rect.top - dr.offsetY) / dr.drawH;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;

      for (let i = st.faces.length - 1; i >= 0; i--) {
        if (pointInBounds(faceBounds(st.faces[i]), nx, ny)) {
          st.setSelectedFace(st.selectedFace === i ? null : i);
          return;
        }
      }

      if (st.markMode) {
        const bitmap = st.image.previewBitmap;
        void (async () => {
          try {
            const face = await detectFaceAt(bitmap, nx, ny);
            if (useEditorStore.getState().image?.previewBitmap !== bitmap)
              return; // superseded
            if (face) useEditorStore.getState().addFace(face);
            else
              useEditorStore
                .getState()
                .setNotice(
                  "Không thấy khuôn mặt ở chỗ bấm — thử bấm đúng vào giữa mặt hơn."
                );
          } catch (err) {
            console.error(err);
          }
        })();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      moved = false;
      if (useEditorStore.getState().zoom > 1) dragging = true;
      canvas.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) moved = true;
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      const store = useEditorStore.getState();
      // CSS-px delta → clip-space delta (clip spans 2 across the canvas)
      store.setPan(
        store.panX + (2 * dx) / canvas.clientWidth,
        store.panY - (2 * dy) / canvas.clientHeight
      );
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!moved) handleClick(e.clientX, e.clientY);
      dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // pointer may already be released
      }
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    const unsubscribe = useEditorStore.subscribe(markDirty);
    const ro = new ResizeObserver(markDirty);
    ro.observe(canvas);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
      ro.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      renderer.dispose();
    };
  }, [setGlSupported]);

  return (
    <div className="absolute inset-0">
      <canvas ref={canvasRef} className="block h-full w-full" />
      {!glSupported && (
        <div className="absolute inset-0 flex items-center justify-center p-8 text-center">
          <div className="max-w-sm rounded-xl border border-red-500/30 bg-red-950/40 p-6 text-sm text-red-200">
            Trình duyệt của bạn không hỗ trợ WebGL2 nên GlowLens không chạy
            được. Hãy thử Chrome, Edge hoặc Safari phiên bản mới.
          </div>
        </div>
      )}
    </div>
  );
}
