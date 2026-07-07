"use client";

import { useEffect, useRef } from "react";
import { faceBounds } from "@/lib/face/faceBounds";
import { computeDisplayRect } from "@/lib/viewTransform";
import { useEditorStore } from "@/store/editorStore";

/**
 * Focus frames around each detected face (corner brackets, à la focus.png).
 * White by default, green for the selected face. Aligned to the WebGL display
 * (fit + zoom + pan) via computeDisplayRect. Pointer-events-none — clicks are
 * handled by EditorCanvas so pan-drag still works underneath.
 */
export default function FaceFrames() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = parent.clientWidth;
      const ch = parent.clientHeight;
      const w = Math.max(1, Math.floor(cw * dpr));
      const h = Math.max(1, Math.floor(ch * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const st = useEditorStore.getState();
      if (!st.image || st.faces.length === 0) return;

      const rect = computeDisplayRect(
        st.image.fullWidth,
        st.image.fullHeight,
        cw,
        ch,
        st.zoom,
        st.panX,
        st.panY
      );

      st.faces.forEach((face, i) => {
        const b = faceBounds(face);
        const x = (rect.offsetX + b.x * rect.drawW) * dpr;
        const y = (rect.offsetY + b.y * rect.drawH) * dpr;
        const bw = b.w * rect.drawW * dpr;
        const bh = b.h * rect.drawH * dpr;
        const selected = st.selectedFace === i;
        drawFocusFrame(
          ctx,
          x,
          y,
          bw,
          bh,
          selected ? "#22c55e" : "rgba(255,255,255,0.85)",
          (selected ? 3 : 2) * dpr
        );
      });
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(parent);
    const unsubscribe = useEditorStore.subscribe(draw);
    return () => {
      ro.disconnect();
      unsubscribe();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
}

function drawFocusFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  lineWidth: number
): void {
  const len = Math.max(lineWidth * 4, Math.min(w, h) * 0.24);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const corner = (cx: number, cy: number, dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(cx + dx * len, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * len);
    ctx.stroke();
  };
  corner(x, y, 1, 1);
  corner(x + w, y, -1, 1);
  corner(x, y + h, 1, -1);
  corner(x + w, y + h, -1, -1);
}
