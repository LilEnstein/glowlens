"use client";

interface DropzoneProps {
  /** Show the centered empty-state prompt (no image loaded yet). */
  visible: boolean;
  /** A file is currently being dragged over the window. */
  isDragging: boolean;
  /** An image is being decoded. */
  decoding: boolean;
  onPick: () => void;
}

/**
 * Overlay for the canvas area: the empty-state prompt + a full-area
 * highlight while a file is dragged in. Actual file handling lives in
 * useImageInput (window-level listeners).
 */
export default function Dropzone({
  visible,
  isDragging,
  decoding,
  onPick,
}: DropzoneProps) {
  return (
    <>
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-20 m-3 rounded-2xl bg-sky-400/5 ring-2 ring-inset ring-sky-400/70" />
      )}

      {visible && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-6">
          <button
            type="button"
            onClick={onPick}
            className="group flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-neutral-700 bg-neutral-900/40 px-8 py-14 text-center transition-colors hover:border-sky-400/70 hover:bg-neutral-900/70 focus:outline-none focus-visible:border-sky-400"
          >
            {decoding ? (
              <span className="text-sm text-neutral-300">Đang tải ảnh…</span>
            ) : (
              <>
                <svg
                  viewBox="0 0 24 24"
                  className="h-10 w-10 text-neutral-500 transition-colors group-hover:text-sky-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M12 16V4m0 0L8 8m4-4l4 4" />
                  <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                </svg>
                <span className="text-base font-medium text-neutral-100">
                  Kéo thả ảnh vào đây
                </span>
                <span className="text-sm text-neutral-400">
                  hoặc bấm để chọn · dán từ clipboard (Ctrl+V)
                </span>
                <span className="mt-1 text-xs text-neutral-600">
                  JPEG · PNG · WebP — ảnh không rời khỏi trình duyệt của bạn
                </span>
              </>
            )}
          </button>
        </div>
      )}
    </>
  );
}
