"use client";

import { useEditorStore } from "@/store/editorStore";

/** Small progress pill shown while the model loads / a face is being detected. */
export default function FaceStatusPill() {
  const faceStatus = useEditorStore((s) => s.faceStatus);

  if (faceStatus !== "loading-model" && faceStatus !== "detecting") return null;

  const text =
    faceStatus === "loading-model"
      ? "Đang tải mô hình nhận diện khuôn mặt… (lần đầu)"
      : "Đang phân tích khuôn mặt…";

  return (
    <div className="pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2">
      <div className="flex items-center gap-2 rounded-full bg-neutral-900/90 px-3 py-1.5 text-xs text-neutral-200 ring-1 ring-inset ring-neutral-700">
        <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
        {text}
      </div>
    </div>
  );
}
