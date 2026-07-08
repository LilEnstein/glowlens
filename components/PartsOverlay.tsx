"use client";

import { useEffect, useRef } from "react";
import { useEditorStore } from "@/store/editorStore";

/**
 * Debug overlay (B1): tints the parsed regions over the image so you can verify
 * face parsing — refined skin mask (green), hair (blue), and the landmark part
 * masks (lips/eyes/iris/cheeks). Fit-contain like LandmarkOverlay (ignores
 * zoom). Off by default; toggled from the control panel.
 */
export default function PartsOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const show = useEditorStore((s) => s.showParts);
  const image = useEditorStore((s) => s.image);
  const mask = useEditorStore((s) => s.mask);
  const hairMask = useEditorStore((s) => s.hairMask);
  const partsA = useEditorStore((s) => s.partsA);
  const partsB = useEditorStore((s) => s.partsB);
  const partsC = useEditorStore((s) => s.partsC);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;

    const tint = (
      ctx: CanvasRenderingContext2D,
      src: HTMLCanvasElement,
      channel: 0 | 1 | 2,
      color: [number, number, number],
      alpha: number,
      rect: { x: number; y: number; w: number; h: number }
    ) => {
      // Isolate one channel of `src` into an alpha stencil, colour it, blit it.
      const tmp = document.createElement("canvas");
      tmp.width = src.width;
      tmp.height = src.height;
      const tctx = tmp.getContext("2d", { willReadFrequently: true });
      if (!tctx) return;
      tctx.drawImage(src, 0, 0);
      const data = tctx.getImageData(0, 0, src.width, src.height);
      const [r, g, b] = color;
      for (let i = 0; i < data.data.length; i += 4) {
        const v = data.data[i + channel];
        data.data[i] = r;
        data.data[i + 1] = g;
        data.data[i + 2] = b;
        data.data[i + 3] = v; // channel coverage → alpha
      }
      tctx.putImageData(data, 0, 0);
      ctx.globalAlpha = alpha;
      ctx.drawImage(tmp, rect.x, rect.y, rect.w, rect.h);
      ctx.globalAlpha = 1;
    };

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(parent.clientWidth * dpr));
      const h = Math.max(1, Math.floor(parent.clientHeight * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      if (!show || !image) return;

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
      const rect = { x: offX, y: offY, w: drawW, h: drawH };

      if (mask) tint(ctx, mask, 0, [56, 189, 248], 0.4, rect);
      if (hairMask) tint(ctx, hairMask, 0, [168, 85, 247], 0.4, rect);
      if (partsA) {
        tint(ctx, partsA, 0, [244, 63, 94], 0.7, rect); // lips
        tint(ctx, partsA, 1, [34, 197, 94], 0.5, rect); // eyes
        tint(ctx, partsA, 2, [250, 204, 21], 0.9, rect); // iris
      }
      if (partsB) tint(ctx, partsB, 0, [251, 113, 133], 0.4, rect); // cheeks
      if (partsC) {
        tint(ctx, partsC, 0, [147, 51, 234], 0.5, rect); // eyeshadow lid
        tint(ctx, partsC, 1, [14, 165, 233], 0.9, rect); // eyeliner
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [show, image, mask, hairMask, partsA, partsB, partsC]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
}
