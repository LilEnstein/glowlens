"use client";

import { useEffect, useRef } from "react";
import { useEditorStore } from "@/store/editorStore";

/**
 * Debug overlay (M2): draws the 478 landmarks per face over the image to
 * verify alignment / flip-Y. A 2D canvas uses a top-left origin, which matches
 * MediaPipe's normalized coordinates — so if the dots land on the face, the
 * WebGL flip-Y and the fit-contain math are consistent. Off by default.
 */
export default function LandmarkOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const show = useEditorStore((s) => s.showLandmarks);
  const faces = useEditorStore((s) => s.faces);
  const image = useEditorStore((s) => s.image);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(parent.clientWidth * dpr));
      const h = Math.max(1, Math.floor(parent.clientHeight * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      if (!show || !image || faces.length === 0) return;

      // Same fit-contain rect the WebGL pass uses, in device pixels.
      const imgAspect = image.fullWidth / image.fullHeight;
      const canvasAspect = w / h;
      let drawW = w;
      let drawH = h;
      let offX = 0;
      let offY = 0;
      if (imgAspect > canvasAspect) {
        drawH = w / imgAspect;
        offY = (h - drawH) / 2;
      } else {
        drawW = h * imgAspect;
        offX = (w - drawW) / 2;
      }

      ctx.fillStyle = "rgba(56, 189, 248, 0.9)";
      const r = Math.max(1, dpr * 0.9);
      for (const face of faces) {
        for (const p of face) {
          ctx.beginPath();
          ctx.arc(offX + p.x * drawW, offY + p.y * drawH, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [show, faces, image]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
}
