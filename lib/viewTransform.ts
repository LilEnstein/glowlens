export interface DisplayRect {
  offsetX: number;
  offsetY: number;
  drawW: number;
  drawH: number;
}

/**
 * The on-screen rectangle (in CSS px) that the image occupies, matching the
 * WebGL final pass: fit-contain, then zoom, then clamped pan. Shared by the
 * face-frame overlay (drawing) and the canvas click handler (hit-testing) so
 * they always agree with what's rendered.
 *
 * A normalized face point (nx, ny) [top-left] maps to:
 *   x = offsetX + nx * drawW,  y = offsetY + ny * drawH
 */
export function computeDisplayRect(
  imgW: number,
  imgH: number,
  cssW: number,
  cssH: number,
  zoom: number,
  panX: number,
  panY: number
): DisplayRect {
  const canvasAspect = cssW / cssH;
  const imgAspect = imgW / imgH;
  let sx = 1;
  let sy = 1;
  if (imgAspect > canvasAspect) sy = canvasAspect / imgAspect;
  else sx = imgAspect / canvasAspect;

  const zx = sx * zoom;
  const zy = sy * zoom;
  const maxPanX = Math.max(0, zx - sx);
  const maxPanY = Math.max(0, zy - sy);
  const px = Math.max(-maxPanX, Math.min(maxPanX, panX));
  const py = Math.max(-maxPanY, Math.min(maxPanY, panY));

  return {
    offsetX: ((1 - zx + px) / 2) * cssW,
    offsetY: ((1 - zy - py) / 2) * cssH, // clip-y is up, css-y is down
    drawW: zx * cssW,
    drawH: zy * cssH,
  };
}
