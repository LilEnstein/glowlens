"use client";

import { useEffect, useRef } from "react";
import { GlRenderer } from "@/lib/gl/renderer";
import { useEditorStore } from "@/store/editorStore";

/**
 * WebGL2 canvas. M0: passthrough render of the preview bitmap, fit-contain,
 * with a HiDPI-aware drawing buffer that re-renders on resize.
 * M1 wires the render loop to slider uniforms.
 */
export default function EditorCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<GlRenderer | null>(null);
  const renderRef = useRef<() => void>(() => {});

  const image = useEditorStore((s) => s.image);
  const glSupported = useEditorStore((s) => s.glSupported);
  const setGlSupported = useEditorStore((s) => s.setGlSupported);

  // Init WebGL2 once.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2", {
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      antialias: false,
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
    rendererRef.current = renderer;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      renderer.render(canvas.width, canvas.height);
    };
    renderRef.current = render;

    const ro = new ResizeObserver(render);
    ro.observe(canvas);
    render();

    return () => {
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
      renderRef.current = () => {};
    };
  }, [setGlSupported]);

  // Push the preview bitmap to the GPU whenever the image changes.
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    if (image) renderer.setImage(image.previewBitmap);
    else renderer.clearImage();
    renderRef.current();
  }, [image]);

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
