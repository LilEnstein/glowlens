"use client";

import { useEffect, useRef } from "react";
import { toColorParams, toSkinParams } from "@/lib/adjustments";
import { GlRenderer } from "@/lib/gl/renderer";
import type { LoadedImage } from "@/lib/imageDecode";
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

        syncSize();
        renderer.setColorParams(toColorParams(state.sliders));
        renderer.setSkinParams(toSkinParams(state.sliders));
        renderer.render(canvas.width, canvas.height);
      }
      raf = requestAnimationFrame(frame);
    };

    const markDirty = () => {
      dirty = true;
    };

    const unsubscribe = useEditorStore.subscribe(markDirty);
    const ro = new ResizeObserver(markDirty);
    ro.observe(canvas);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
      ro.disconnect();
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
