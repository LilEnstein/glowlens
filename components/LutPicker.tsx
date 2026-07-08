"use client";

import { useEffect, useRef } from "react";
import { LUTS, loadLutBitmap, type LutPreset } from "@/lib/luts";
import { useEditorStore } from "@/store/editorStore";

// Small reference sample the thumbnails are graded through: a hue sweep (x) over
// a luma ramp (y), so warm/cool/contrast/B&W looks read at a glance.
const THUMB_W = 72;
const THUMB_H = 48;

function hsv2rgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  const m = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ][i % 6];
  return [m[0], m[1], m[2]];
}

let sampleCache: ImageData | null = null;
function sampleImage(): ImageData {
  if (sampleCache) return sampleCache;
  const data = new Uint8ClampedArray(THUMB_W * THUMB_H * 4);
  for (let y = 0; y < THUMB_H; y++) {
    for (let x = 0; x < THUMB_W; x++) {
      const u = x / (THUMB_W - 1);
      const v = y / (THUMB_H - 1);
      const [r, g, b] = hsv2rgb(u, 0.5, 0.3 + 0.62 * (1 - v));
      const i = (y * THUMB_W + x) * 4;
      data[i] = r * 255;
      data[i + 1] = g * 255;
      data[i + 2] = b * 255;
      data[i + 3] = 255;
    }
  }
  sampleCache = new ImageData(data, THUMB_W, THUMB_H);
  return sampleCache;
}

/** Map the sample through a decoded LUT (nearest cube cell — good enough for a
 *  thumbnail) and paint it into the canvas. */
function paintThumb(canvas: HTMLCanvasElement, lutPixels: Uint8ClampedArray) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const sample = sampleImage();
  const out = new Uint8ClampedArray(sample.data.length);
  const lut = (px: number, py: number, ch: number) =>
    lutPixels[(py * 512 + px) * 4 + ch];
  for (let i = 0; i < sample.data.length; i += 4) {
    const r = sample.data[i] / 255;
    const g = sample.data[i + 1] / 255;
    const b = sample.data[i + 2] / 255;
    const bi = Math.round(b * 63);
    const cellX = bi % 8;
    const cellY = Math.floor(bi / 8);
    const px = cellX * 64 + Math.round(r * 63);
    const py = cellY * 64 + Math.round(g * 63);
    out[i] = lut(px, py, 0);
    out[i + 1] = lut(px, py, 1);
    out[i + 2] = lut(px, py, 2);
    out[i + 3] = 255;
  }
  ctx.putImageData(new ImageData(out, THUMB_W, THUMB_H), 0, 0);
}

function LutThumb({
  lut,
  selected,
  onClick,
}: {
  lut: LutPreset;
  selected: boolean;
  onClick: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const bmp = await loadLutBitmap(lut.id);
      if (cancelled || !bmp || !canvasRef.current) return;
      // Decode the LUT PNG to raw pixels once, then map the sample.
      const off = document.createElement("canvas");
      off.width = 512;
      off.height = 512;
      const octx = off.getContext("2d", { willReadFrequently: true });
      if (!octx) return;
      octx.drawImage(bmp, 0, 0);
      const pixels = octx.getImageData(0, 0, 512, 512).data;
      if (!cancelled) paintThumb(canvasRef.current, pixels);
    })();
    return () => {
      cancelled = true;
    };
  }, [lut.id]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      title={lut.name}
      className={`group relative overflow-hidden rounded-lg ring-1 transition ${
        selected
          ? "ring-2 ring-sky-400"
          : "ring-inset ring-neutral-800 hover:ring-neutral-600"
      }`}
    >
      <canvas
        ref={canvasRef}
        width={THUMB_W}
        height={THUMB_H}
        className="block h-full w-full"
      />
      <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1.5 py-0.5 text-left text-[10px] text-neutral-200">
        {lut.name}
      </span>
    </button>
  );
}

/** Grid of cinematic LUT thumbnails (M4). Picking a LUT sets a sensible default
 *  intensity if it was zero; picking the active one again clears it. */
export default function LutPicker({ disabled }: { disabled?: boolean }) {
  const lutId = useEditorStore((s) => s.lutId);
  const setLut = useEditorStore((s) => s.setLut);
  const setSlider = useEditorStore((s) => s.setSlider);
  const intensity = useEditorStore((s) => s.sliders.lutIntensity);

  const pick = (id: string) => {
    if (lutId === id) {
      setLut(null);
      return;
    }
    setLut(id);
    if (intensity === 0) setSlider("lutIntensity", 80);
  };

  return (
    <div
      className={`grid grid-cols-3 gap-2 ${disabled ? "pointer-events-none opacity-40" : ""}`}
    >
      {LUTS.map((lut) => (
        <LutThumb
          key={lut.id}
          lut={lut}
          selected={lutId === lut.id}
          onClick={() => pick(lut.id)}
        />
      ))}
    </div>
  );
}
