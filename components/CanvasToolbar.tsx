"use client";

import { useEditorStore } from "@/store/editorStore";

const ZOOM_MIN = 1;
const ZOOM_MAX = 8;

/** Floating toolbar over the canvas: rotate + zoom controls. */
export default function CanvasToolbar({ onRotate }: { onRotate: () => void }) {
  const zoom = useEditorStore((s) => s.zoom);
  const setZoom = useEditorStore((s) => s.setZoom);
  const resetView = useEditorStore((s) => s.resetView);

  const zoomBy = (factor: number) => {
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * factor));
    if (next <= 1) resetView();
    else setZoom(next);
  };

  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-neutral-700 bg-neutral-900/90 px-1.5 py-1 text-neutral-200 shadow-lg backdrop-blur">
      <IconButton label="Xoay 90°" onClick={onRotate}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 12a9 9 0 1 1-3-6.7" />
          <path d="M21 3v4h-4" />
        </svg>
      </IconButton>

      <span className="mx-0.5 h-4 w-px bg-neutral-700" />

      <IconButton label="Thu nhỏ" onClick={() => zoomBy(1 / 1.25)} disabled={zoom <= ZOOM_MIN}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <path d="M5 12h14" />
        </svg>
      </IconButton>

      <button
        type="button"
        onClick={resetView}
        className="min-w-[3.25rem] rounded px-1 text-center text-xs tabular-nums text-neutral-300 hover:text-white"
        title="Vừa khung (100%)"
      >
        {Math.round(zoom * 100)}%
      </button>

      <IconButton label="Phóng to" onClick={() => zoomBy(1.25)} disabled={zoom >= ZOOM_MAX}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </IconButton>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-30"
    >
      {children}
    </button>
  );
}
